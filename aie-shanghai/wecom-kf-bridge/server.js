// WeCom 微信客服 bridge for AIE shanghai (2026-10-27). Runs on the partner's own server, whose IP is in the app's
// 企业可信 IP list and whose filed domain receives the callback. Node 18+, no dependencies:  node server.js
//
// 1. WeCom posts an encrypted callback (kf_msg_or_event) to PATH; we answer "success" at once and work in the background.
// 2. We pull the new messages with kf/sync_msg (cursor kept in DATA_DIR), and for each WeChat user's text:
// 3. ask the assistant (POST UPSTREAM_API) and send the answer back with kf/send_msg
//    (at most 5 messages of up to 2048 bytes each, inside the 48 hours after the user's last message).
// enter_session (the user opened the 客服 link) sends the welcome; its scene_param can carry an event code.
// All WeCom secrets stay in this process's environment; the assistant's service never sees them.
"use strict";
const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const C = {
  port: Number(process.env.PORT || 8790),
  path: process.env.PATH_PREFIX || "/wecom/kf",
  corpId: process.env.WECOM_CORP_ID || "",
  secret: process.env.WECOM_SECRET || "",
  token: process.env.WECOM_TOKEN || "",
  aesKey: process.env.WECOM_AES_KEY || "",
  api: (process.env.WECOM_API_BASE || "https://qyapi.weixin.qq.com").replace(/\/$/, ""),
  upstream: process.env.UPSTREAM_API || "",
  upstreamKey: process.env.UPSTREAM_KEY || "",   // lets the service count each WeChat user on its own, not this one server IP
  // names in the assistant's answers to show differently in WeChat, "from=to,from=to" (never inside a web address)
  rename: String(process.env.RENAME || "").split(",").map((x) => x.split("=")).filter((x) => x[0] && x[1] !== undefined).map(([a, b]) => [a.trim(), b.trim()]),
  // web addresses on these hosts (and their subdomains) are left out of the answers, "host,host"
  dropLinks: String(process.env.DROP_LINKS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
  defaultNode: process.env.DEFAULT_NODE || "aie-shanghai-2026",
  codes: Object.fromEntries(String(process.env.CODES || "AIESH26=aie-shanghai-2026").split(",").map((x) => x.split("=").map((y) => y.trim())).filter((x) => x[0] && x[1])),
  welcome: process.env.WELCOME || "你好，这里是 AIE shanghai。AI Engineer 上海 2026（11 月 5–6 日，上海虹桥希尔顿）讲者和组织者的 bot 都在这里，想找谁、想问什么，直接说。\n\n（回答由 AI 生成。）",
  dataDir: process.env.DATA_DIR || path.join(__dirname, "data"),
};
const log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- WeCom callback crypto (WXBizMsgCrypt: AES-256-CBC, PKCS#7 to 32 bytes, SHA1 signature) ---------- */
function keyIv(aesKey) { const key = Buffer.from(aesKey + "=", "base64"); if (key.length !== 32) throw new Error("WECOM_AES_KEY must be the 43-character EncodingAESKey"); return { key, iv: key.subarray(0, 16) }; }
function signature(token, timestamp, nonce, encrypt) { return crypto.createHash("sha1").update([token, timestamp, nonce, encrypt].sort().join("")).digest("hex"); }
function decrypt(aesKey, encrypted, corpId) {
  const { key, iv } = keyIv(aesKey);
  const d = crypto.createDecipheriv("aes-256-cbc", key, iv); d.setAutoPadding(false);
  let buf = Buffer.concat([d.update(Buffer.from(encrypted, "base64")), d.final()]);
  const pad = buf[buf.length - 1]; if (pad < 1 || pad > 32) throw new Error("bad padding");
  buf = buf.subarray(0, buf.length - pad);
  const len = buf.readUInt32BE(16), msg = buf.subarray(20, 20 + len).toString("utf8"), rid = buf.subarray(20 + len).toString("utf8");
  if (corpId && rid !== corpId) throw new Error("receive id does not match WECOM_CORP_ID");
  return msg;
}
function encrypt(aesKey, msg, corpId) {   // used by the self-test
  const { key, iv } = keyIv(aesKey);
  const body = Buffer.from(msg, "utf8"), len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  let buf = Buffer.concat([crypto.randomBytes(16), len, body, Buffer.from(corpId, "utf8")]);
  const pad = 32 - (buf.length % 32); buf = Buffer.concat([buf, Buffer.alloc(pad, pad)]);
  const c = crypto.createCipheriv("aes-256-cbc", key, iv); c.setAutoPadding(false);
  return Buffer.concat([c.update(buf), c.final()]).toString("base64");
}
const xmlField = (xml, tag) => { const m = String(xml).match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${tag}>`)); return m ? (m[1] ?? m[2] ?? "") : ""; };

/* ---------- state: the sync cursor per 客服账号, each user's event, recently handled message ids ---------- */
const STATE_FILE = path.join(C.dataDir, "state.json");
let state = { cursor: {}, users: {}, seen: [] };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) }; } catch (e) { /* first run */ }
function save() { fs.mkdirSync(C.dataDir, { recursive: true }); const tmp = STATE_FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, STATE_FILE); }
const seen = new Set(state.seen);
// the ids dropped from the saved list leave the in-memory set too (11-26), else it grows for as long as the bridge runs
function markSeen(id) { seen.add(id); state.seen.push(id); if (state.seen.length > 3000) { for (const old of state.seen.splice(0, state.seen.length - 2000)) seen.delete(old); } }

/* ---------- WeCom API ---------- */
let tok = { value: "", until: 0 };
async function accessToken(force) {
  if (!force && tok.value && Date.now() < tok.until) return tok.value;
  const r = await fetch(`${C.api}/cgi-bin/gettoken?corpid=${encodeURIComponent(C.corpId)}&corpsecret=${encodeURIComponent(C.secret)}`).then((x) => x.json());
  if (!r.access_token) throw new Error(`gettoken ${r.errcode} ${r.errmsg}`);
  tok = { value: r.access_token, until: Date.now() + (Number(r.expires_in || 7200) - 300) * 1000 };
  return tok.value;
}
async function wecom(apiPath, body) {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${C.api}/cgi-bin/${apiPath}?access_token=${await accessToken(i > 0)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json());
    if (r.errcode === 42001 || r.errcode === 40014) continue;   // token expired: fetch a new one, once
    if (r.errcode) { const e = new Error(`${apiPath} ${r.errcode} ${r.errmsg}`); e.code = r.errcode; throw e; }
    return r;
  }
  throw new Error(`${apiPath}: access token refused twice`);
}

/* ---------- the assistant ---------- */
const contactOf = (userid) => "web-" + crypto.createHash("sha256").update(C.corpId + ":" + userid).digest("hex").slice(0, 12);
async function askUpstream(userid, text) {
  const u = state.users[userid] || {};
  const body = { contact: contactOf(userid), text: text.slice(0, 500), node: u.node || C.defaultNode };
  if (!u.lang) { u.lang = /[㐀-鿿]/.test(text) ? "zh-Hans" : "en"; body.lang = u.lang; state.users[userid] = { ...u, at: Date.now() }; save(); }
  const r = await fetch(C.upstream, { method: "POST", headers: { "content-type": "application/json", ...(C.upstreamKey ? { "x-bridge-key": C.upstreamKey } : {}) }, body: JSON.stringify(body) });
  if (r.status === 429) return { busy: true };
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  return { reply: String((await r.json()).reply || "") };
}
// the reply as WeChat text: picture cards keep only their caption (the card images carry the service's own name),
// DROP_LINKS addresses left out, names shown as RENAME says, paragraphs packed into at most 5 messages of up to 2000 bytes
const bytes = (s) => Buffer.byteLength(s, "utf8");
function cutBytes(s, max) { let out = ""; for (const ch of s) { if (bytes(out + ch) > max) break; out += ch; } return out; }
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const URL_CH = "[^\\s，。！？；、）)」』\"'<>]";   // an address may not end in . , ; : ! ? (the sentence's own)
const URL_PATH = `/(?:${URL_CH}*[^\\s，。！？；、）)」』"'<>.,;:!?])?`, URL_TAIL = `(?:${URL_PATH})?`;
function rewrite(text) {
  if (C.dropLinks.length) {
    const hosts = C.dropLinks.map(esc).join("|");
    const link = new RegExp(`(?:https?://(?:[\\w-]+\\.)*(?:${hosts})${URL_TAIL}|(?<![\\w.@/-])(?:[\\w-]+\\.)+(?:${hosts})${URL_TAIL}|(?<![\\w.@/-])(?:${hosts})${URL_PATH})`, "gi");
    // the sentence that held the address goes with it ("详见 <address>", "报名入口：<address>")
    text = text.split("\n").map((line) => {
      const marked = line.replace(link, "\u0000"); if (marked === line) return line;
      const kept = (marked.match(/[^。！？；]*?(?:[。！？；]+|[.!?;](?=\s|$)|$)/g) || []).filter((x) => x && !x.includes("\u0000")).join("").trim();
      return kept || null;
    }).filter((line) => line !== null).join("\n");
  }
  for (const [a, b] of C.rename) text = text.replace(new RegExp(`(?<![\\w./@-])${esc(a)}(?![\\w/-]|\\.[a-z])`, "gi"), b);
  return text;
}
function toMessages(reply) {
  const parts = [];
  const text = rewrite(String(reply));
  for (const raw of text.replace(/^[ \t]+/gm, "").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)) {
    const m = raw.match(/^\[\[img:[^\]]+\]\]\s*([\s\S]*)$/);
    if (!m) { parts.push(raw); continue; }
    if (m[1]) parts.push(m[1]);
  }
  const MAX = 2000, msgs = []; let cur = "";
  for (let p of parts) {
    const cand = cur ? cur + "\n\n" + p : p;
    if (bytes(cand) <= MAX) { cur = cand; continue; }
    if (cur) msgs.push(cur);
    while (bytes(p) > MAX) { const head = cutBytes(p, MAX); msgs.push(head); p = p.slice(head.length); }
    cur = p;
  }
  if (cur) msgs.push(cur);
  if (msgs.length > 5) { msgs.length = 5; msgs[4] = cutBytes(msgs[4], MAX - 80) + "\n\n（回答太长，后面没发完，可以接着问“继续”。）"; }
  return msgs.length ? msgs : ["（这次没有拿到回答，过一会儿再问一次试试。）"];
}

/* ---------- handling ---------- */
const perUser = new Map();   // one conversation at a time per WeChat user, in order
function queue(userid, job) { const prev = perUser.get(userid) || Promise.resolve(); const next = prev.then(job, job).catch((e) => log("job", userid.slice(0, 8), String(e.message || e))); perUser.set(userid, next); return next; }
async function send(openKfId, userid, content) { return wecom("kf/send_msg", { touser: userid, open_kfid: openKfId, msgtype: "text", text: { content } }); }
async function onText(openKfId, userid, text) {
  const u = state.users[userid] || {};
  if (!u.assist) {   // a session can only be written to while "new" or "handled by the assistant"
    try { await wecom("kf/service_state/trans", { open_kfid: openKfId, external_userid: userid, service_state: 1 }); } catch (e) { log("service_state", e.message); }
    state.users[userid] = { ...state.users[userid], assist: true }; save();
  }
  const t0 = Date.now(), a = await askUpstream(userid, text);
  if (a.busy) return send(openKfId, userid, "现在问的人有点多，过一会儿再问一次吧。");
  const msgs = toMessages(a.reply);
  for (const m of msgs) await send(openKfId, userid, m);
  log("answered", userid.slice(0, 8), `${msgs.length} msg`, `${Math.round((Date.now() - t0) / 1000)}s`);
}
async function onEvent(openKfId, ev) {
  if (ev.event_type === "enter_session") {
    const userid = ev.external_userid, code = String(ev.scene_param || "").trim().toUpperCase();
    const node = C.codes[code];
    state.users[userid] = { ...state.users[userid], ...(node ? { node } : {}), at: Date.now() }; save();
    if (ev.welcome_code && C.welcome) { try { await wecom("kf/send_msg_on_event", { code: ev.welcome_code, msgtype: "text", text: { content: C.welcome } }); } catch (e) { log("welcome", e.message); } }
    log("enter_session", userid.slice(0, 8), code || "-", node || "(default)");
  } else if (ev.event_type === "msg_send_fail") log("send failed", ev.fail_msgid, "type", ev.fail_type);
}
let syncing = Promise.resolve();
function sync(openKfId, cbToken) {
  syncing = syncing.then(async () => {
    let more = 1;
    while (more) {
      const r = await wecom("kf/sync_msg", { cursor: state.cursor[openKfId] || "", token: cbToken, limit: 1000, open_kfid: openKfId });
      more = r.has_more;
      if (r.next_cursor) state.cursor[openKfId] = r.next_cursor;
      for (const m of r.msg_list || []) {
        if (seen.has(m.msgid)) continue;
        markSeen(m.msgid);
        if (m.origin === 4 && m.msgtype === "event") onEvent(openKfId, m.event || {});
        else if (m.origin === 3 && m.msgtype === "text") { const t = String(m.text && m.text.content || "").trim(); if (t) queue(m.external_userid, () => onText(openKfId, m.external_userid, t)); }
        else if (m.origin === 3) queue(m.external_userid, () => send(openKfId, m.external_userid, "目前只看得懂文字消息，换成文字再问一次吧。"));
      }
      save();
    }
  }).catch((e) => log("sync", String(e.message || e)));
  return syncing;
}

/* ---------- HTTP ---------- */
function handle(req, res) {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname === C.path + "/health") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, configured: !!(C.corpId && C.secret && C.token && C.aesKey && C.upstream), defaultNode: C.defaultNode })); }
  if (u.pathname !== C.path) { res.writeHead(404); return res.end(); }
  const q = Object.fromEntries(u.searchParams);
  // URL check when the address is saved in the admin console: verify, decrypt echostr, send it back
  if (req.method === "GET") {
    try {
      if (signature(C.token, q.timestamp, q.nonce, q.echostr) !== q.msg_signature) throw new Error("signature");
      res.writeHead(200, { "content-type": "text/plain" }); res.end(decrypt(C.aesKey, q.echostr, C.corpId)); log("URL check passed");
    } catch (e) { log("URL check failed:", e.message); res.writeHead(403); res.end(); }
    return;
  }
  if (req.method !== "POST") { res.writeHead(405); return res.end(); }
  let raw = "";
  req.on("data", (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
  req.on("end", () => {
    let inner = "";
    try {
      const enc = xmlField(raw, "Encrypt");
      if (signature(C.token, q.timestamp, q.nonce, enc) !== q.msg_signature) throw new Error("signature");
      inner = decrypt(C.aesKey, enc, C.corpId);
    } catch (e) { log("callback rejected:", e.message); res.writeHead(403); return res.end(); }
    res.writeHead(200, { "content-type": "text/plain" }); res.end("success");   // answer at once; the work happens after
    if (xmlField(inner, "Event") === "kf_msg_or_event") sync(xmlField(inner, "OpenKfId"), xmlField(inner, "Token"));
  });
}

// node server.js --check: the settings, the app's access (trusted IP, 客服账号 handed to it) and the assistant's address
async function check() {
  const say = (ok, what, more) => console.log(`${ok ? "✓" : "✗"} ${what}${more ? "  " + more : ""}`);
  const miss = ["WECOM_CORP_ID", "WECOM_SECRET", "WECOM_TOKEN", "WECOM_AES_KEY", "UPSTREAM_API"].filter((k) => !process.env[k]);
  say(!miss.length, "环境变量", miss.length ? "缺 " + miss.join(", ") : "");
  try { keyIv(C.aesKey); say(true, "EncodingAESKey 格式"); } catch (e) { say(false, "EncodingAESKey 格式", "应为 43 位"); }
  try { await accessToken(true); say(true, "企业 ID + Secret 换到 access_token"); } catch (e) { say(false, "换 access_token", e.message); return; }
  try {
    const r = await wecom("kf/account/list", { offset: 0, limit: 100 });
    const list = r.account_list || [];
    say(list.length > 0, "调接口（企业可信 IP 已生效）", list.length ? "" : "没有客服账号交给这个应用");
    for (const a of list) say(a.manage_privilege !== false, `客服账号「${a.name}」`, a.manage_privilege === false ? "还没交给这个应用管理" : "由这个应用管理");
  } catch (e) { say(false, "调接口", e.code === 60020 ? "60020：这台服务器的公网 IP 不在应用的「企业可信 IP」里" : e.message); }
  if (C.upstream) {
    const t0 = Date.now();
    try { const r = await fetch(C.upstream, { method: "GET", signal: AbortSignal.timeout(15000) }); say(r.status < 500, "回答服务能连上", `HTTP ${r.status}，${Date.now() - t0} ms`); }
    catch (e) { say(false, "回答服务能连上", String(e.message || e)); }
  }
}

if (require.main === module) {
  if (process.argv.includes("--check")) check().then(() => process.exit(0));
  else {
    if (!(C.corpId && C.secret && C.token && C.aesKey && C.upstream)) log("warning: set WECOM_CORP_ID, WECOM_SECRET, WECOM_TOKEN, WECOM_AES_KEY, UPSTREAM_API");
    http.createServer(handle).listen(C.port, () => log(`wecom-kf-bridge on :${C.port}${C.path} (default event ${C.defaultNode})`));
  }
}
module.exports = { signature, decrypt, encrypt, toMessages, rewrite, xmlField, contactOf, handle };
