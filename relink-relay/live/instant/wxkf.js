import { observeDelivery, createLogger, deliveryReceipt, traceContext, logSpan } from "../observability.js";
import { fetchPublic } from "../public-fetch.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/wxkf.js");
// WeChat Customer Service API, cached media and per-conversation delivery window.
import { handlesLoad, showDeep, imHide } from "../handles.js";
import { wxkfTransport } from "./test-env-keys.js";
import { AsyncLocalStorage } from "node:async_hooks";

// More than one WeChat customer-service app in the corp (12-01, the user: the "a network" 客服 under its own self-built app
// "a network", as Feishu's and DingTalk's): the default app is WXKF_SECRET / WXKF_TOKEN / WXKF_AESKEY as before (key "");
// each other app has a key in WXKF_APPS ("anetwork") with WXKF_SECRET_<KEY>, WXKF_TOKEN_<KEY>, WXKF_AESKEY_<KEY> (the same
// WXKF_CORPID) and WXKF_KFIDS_<KEY>, the open_kfids it manages. Its callbacks come to /wxkf/<key>; a call is made with the
// app of the 客服 account it is for: the one the pull or turn runs in (withWxkfApp), else the body's open_kfid. Media ids
// are shared by every app of a corp, so an upload may use any.
const WX_APP = new AsyncLocalStorage();
const envKey = (key) => String(key || "").toUpperCase().replace(/[^A-Z0-9]/g, "_");
export function wxkfAppKeys(env) {
  return String(env.WXKF_APPS || "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9_-]{1,32}$/.test(x));
}
export function wxkfApp(env, key = "") {
  key = String(key || "").toLowerCase();
  if (!key) return { key: "", secret: env.WXKF_SECRET, token: env.WXKF_TOKEN, aeskey: env.WXKF_AESKEY };
  if (!wxkfAppKeys(env).includes(key)) return null;
  const K = envKey(key);
  return { key, secret: env[`WXKF_SECRET_${K}`], token: env[`WXKF_TOKEN_${K}`], aeskey: env[`WXKF_AESKEY_${K}`] };
}
// the app that manages a 客服 account (open_kfid): the one whose WXKF_KFIDS_<KEY> lists it, else the default
export function wxkfAppOfKf(env, kf) {
  const k = String(kf || "");
  return k && wxkfAppKeys(env).find((key) => String(env[`WXKF_KFIDS_${envKey(key)}`] || "").split(",").map((x) => x.trim()).includes(k)) || "";
}
export const withWxkfApp = (key, fn) => WX_APP.run(String(key || ""), fn);
const appFor = (env, body) => WX_APP.getStore() ?? wxkfAppOfKf(env, body && !(body instanceof Uint8Array) ? body.open_kfid : "");

const WXKF_WINDOW = 47.5 * 36e5;
// the upload as bytes with a known length: WeChat reads a streamed FormData body as empty (44001)
const WXKF_BOUNDARY = "andbotwxkf7c1e";
const PENDING_LIFETIME = 3 * 864e5;
// Age is evaluated whenever the queue is read; no timer or operator action is required.
export function wxkfPending(items, now = Date.now()) {
  return items.map(x => ({ ...x, at: x.at ?? now, id: x.id || crypto.randomUUID() }))
    .filter(x => now < x.at + PENDING_LIFETIME)
    .map(x => x.deliveryState === "sending" && now - (x.sendingAt ?? x.at) > 10 * 60e3
      ? { ...x, deliveryState: "abnormal" } : x);
}
// KV requires at least 60 seconds until physical expiration. Logical expiration
// is still checked per entry, including when newer messages keep the key alive.
const queueOptions = items => ({ expiration: Math.ceil(Math.max(Date.now() + 60e3, ...items.map(x => x.at + PENDING_LIFETIME)) / 1000) });

async function wxkfFetch(env, path, init = {}) {
  const { base, proxyKey } = await wxkfTransport(env);
  const headers = { ...init.headers };
  if (proxyKey) headers["x-proxy-key"] = proxyKey;
  return fetch(`${base}/cgi-bin/${path}`, { ...init, headers });
}

const atKey = (key) => key ? `wxkf:at:${key}` : "wxkf:at";
async function wxkfToken(env, key = WX_APP.getStore() ?? "") {
  const app = wxkfApp(env, key);
  if (!app || key && !app.secret) throw new Error(`wxkf app ${key} not configured`);
  let at = await env.RL.get(atKey(key));
  if (!at) {
    const path = `gettoken?corpid=${encodeURIComponent(env.WXKF_CORPID)}&corpsecret=${encodeURIComponent(app.secret)}`;
    const t = await (await wxkfFetch(env, path)).json();
    if (!t.access_token) throw new Error(`wxkf gettoken ${t.errcode} ${t.errmsg || ""}`);
    at = t.access_token;
    await env.RL.put(atKey(key), at, { expirationTtl: Math.max(60, (t.expires_in || 7200) - 300) });
  }
  return at;
}
export async function wxkfApi(env, path, body) {
  const key = appFor(env, body);
  const call = async () => {
    const token = await wxkfToken(env, key);
    const multipart = body instanceof Uint8Array;
    const response = await wxkfFetch(env, `${path}${path.includes("?") ? "&" : "?"}access_token=${token}`, {
      method: "POST",
      headers: { "Content-Type": multipart ? `multipart/form-data; boundary=${WXKF_BOUNDARY}` : "application/json" },
      body: multipart ? body : JSON.stringify(body),
    });
    return response.json();
  };
  let j = await call();
  if ([40014, 42001, 41001].includes(j.errcode)) { await env.RL.delete(atKey(key)); j = await call(); }
  if (j.errcode) {
    const error = new Error(`wxkf ${path} ${j.errcode} ${j.errmsg || ""}`);
    error.wxkfRejected = true;
    throw error;
  }
  return j;
}
// a picture someone sent (media_id from sync_msg): fetched with the token, kept a day in KV as "kv:<key>" for readImages
export async function wxkfMedia(env, media_id, msgid) {
  const get = async () => {
    const at = await wxkfToken(env);
    return wxkfFetch(env, `media/get?access_token=${at}&media_id=${encodeURIComponent(media_id)}`);
  };
  let r = await get(), type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!type.startsWith("image/")) { await env.RL.delete(atKey(WX_APP.getStore() ?? "")); r = await get(); type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase(); }
  if (!r.ok || !type.startsWith("image/")) throw new Error(`media/get ${r.status} ${type} ${(await r.text()).slice(0, 120)}`);
  const buf = await r.arrayBuffer();
  if (buf.byteLength > 1e7) throw new Error("media too big");
  const key = `wxkfimg:${String(msgid || media_id).replace(/[^\w-]/g, "").slice(0, 80)}`;
  await env.RL.put(key, buf, { expirationTtl: 864e2, metadata: { type } });
  return `kv:${key}`;
}
// chat = "<open_kfid>|<external_userid>": one message of any type, counted against the window and the five
export async function wxkfSendMsg(env, chat, msgtype, body, o = {}) {
  return observeDelivery("wxkf", async () => {
  await handlesLoad(env);
  body = imHide(showDeep(body));
  // the count here is only an estimate (KV: the reset on their message and the counts from sends race and read stale
  // values; 11-01 it blocked a reply WeChat would have taken): WeChat itself refuses what is over its limit
  const [open_kfid, touser] = String(chat).split("|"), qk = `wxkf:q:${touser}`, q = await env.RL.get(qk, "json") || { n: 0, at: 0 };
  // the fifth is always a 继续 (11-06, the user: "我们不是永远会保持不要用完的吗？然后再上一条就让它点、有一个交互嘛，就是'继续
  // 发送'"): what would have used it, and anything after it, waits (wxkf:pend:<touser>) and goes when they tap (wxkfCont);
  // their tap is a message of theirs, so WeChat opens five more
  if (!o.cont && q.at && Date.now() - q.at <= WXKF_WINDOW && q.n >= 4) {
    if (o.replay) { await wxkfTease(env, chat); return false; }
    const pk = `wxkf:pend:${touser}`, pend = wxkfPending(await env.RL.get(pk, "json") || []);
    pend.push({ msgtype, body, at: Date.now(), logContext: traceContext() });
    const retained = pend.filter(x => ["sending", "abnormal"].includes(x.deliveryState) || pend.indexOf(x) >= pend.length - 20);
    await env.RL.put(pk, JSON.stringify(retained), queueOptions(retained));
    await deliveryReceipt("wxkf", "deferred");
    if (q.n === 4) {
      const zh = /[\u3400-\u9fff]/.test(JSON.stringify(body)) || !/[a-z]{3}/i.test(JSON.stringify(body));
      await wxkfSendMsg(env, chat, "msgmenu", { head_content: zh ? WX_CONT_LINE.zh : WX_CONT_LINE.en, list: [{ type: "click", click: { id: "m|cont", content: zh ? WX_CONT.zh : WX_CONT.en } }] }, { cont: true });
    }
    return;
  }
  try {
    const receipt = await wxkfApi(env, "kf/send_msg", { touser, open_kfid, msgtype, [msgtype]: body });
    await deliveryReceipt("wxkf", "accepted", receipt.msgid);
  } catch (e) {
    // 95018: the conversation is in a state the API may not send in (only 0 未处理 / 1 智能助手 may). 11-04 a
    // conversation from before the switch to the 企业微信 app sat with a human (3) and every reply was refused, with no
    // way for the user to find it: 0 is moved to 1 and the reply goes out; 2 (queue) and 3 (human) are ended (4), so the
    // person's next message opens a new conversation the bot answers (this one reply is lost)
    // 95001: WeChat says the five are used up though the count here said otherwise (11-06 09:55: two of six pictures
    // refused, the count at 4 of 5): the count takes WeChat's word, so nothing more is tried until they write
    if (/ 95001 /.test(String(e?.message))) { await env.RL.put(qk, JSON.stringify({ ...q, n: 5 }), { expirationTtl: 3 * 86400 }).catch(() => {}); throw e; }
    if (!/ 95018 /.test(String(e?.message))) throw e;
    const st = (await wxkfApi(env, "kf/service_state/get", { open_kfid, external_userid: touser }).catch(() => ({}))).service_state;
    projectLog.error("wxkf stuck session", 94, JSON.stringify({ state: st }));
    if (st === 0) {
      await wxkfApi(env, "kf/service_state/trans", { open_kfid, external_userid: touser, service_state: 1 });
      const receipt = await wxkfApi(env, "kf/send_msg", { touser, open_kfid, msgtype, [msgtype]: body });
      await deliveryReceipt("wxkf", "accepted", receipt.msgid);
    } else {
      if (st === 2 || st === 3) await wxkfApi(env, "kf/service_state/trans", { open_kfid, external_userid: touser, service_state: 4 }).catch((x) => projectLog.error("wxkf end session", 100, x));
      throw e;
    }
  }
  q.n++;
  await env.RL.put(qk, JSON.stringify(q), { expirationTtl: 3 * 86400 });
  return true;

  }, true);
}
// their tap on 继续: what waited goes out in order, the fifth again a 继续 when more is left; nothing waiting here
// (it was held on their thread instead), false: the tap goes on as 有人找我吗, which shows what was held
export async function wxkfCont(env, chat) {
  const touser = String(chat).split("|")[1], pk = `wxkf:pend:${touser}`, pend = wxkfPending(await env.RL.get(pk, "json") || []);
  if (!pend.length) { await env.RL.delete(pk); return false; }
  // Upgrade old entries before sending. Never remove the durable queue up front.
  for (const x of pend) x.id ||= crypto.randomUUID();
  await env.RL.put(pk, JSON.stringify(pend), queueOptions(pend));
  for (const x of pend) {
    // A process may have exited after WeChat accepted the message but before its
    // acknowledgement was saved. Skip it without blocking later messages.
    const update = async (state, remove = false) => {
      const current = await env.RL.get(pk, "json");
      if (!Array.isArray(current)) throw new Error("wxkf continuation queue unavailable");
      const live = wxkfPending(current);
      const next = remove ? live.filter(item => item.id !== x.id) : live.map(item => item.id === x.id ? { ...item, deliveryState: state, ...(state === "sending" ? { sendingAt: Date.now() } : {}) } : item);
      if (next.length) await env.RL.put(pk, JSON.stringify(next), queueOptions(next));
      else await env.RL.delete(pk);
    };
    if (["sending", "abnormal"].includes(x.deliveryState)) continue;
    await update("sending");
    let sent;
    try {
      sent = await logSpan("channel.retry", { channel: "wxkf" }, () => wxkfSendMsg(env, chat, x.msgtype, x.body, { replay: true }), x.logContext);
    } catch (e) {
      if (e.wxkfRejected) await update("ready");
      projectLog.error("wxkf cont", 115, e);
      if (e.wxkfRejected) break;
      continue;
    }
    if (sent === false) { await update("ready"); break; }
    await update(null, true);
  }
  return true;
}
// the button and the line above it (11-06, the user: "ok 继续在线 吧…在最后一条消息中也告诉他，点击一下…这样才能收到消息？因为微信客服的
// 消息数有时候会受限"): why they tap, said every time
const WX_CONT = { zh: "继续在线", en: "Stay online" };
const WX_CONT_LINE = { zh: "微信客服能发的消息条数有限，点一下「继续在线」，后面的消息才能收到。", en: "WeChat limits how many messages we can send you: tap Stay online to keep getting them." };
// something held on their thread for want of room while one message is left: that one is the 继续在线, once per window
export async function wxkfTease(env, chat) {
  const touser = String(chat).split("|")[1], q = await env.RL.get(`wxkf:q:${touser}`, "json").catch(() => null);
  if (!q?.at || Date.now() - q.at > WXKF_WINDOW || q.n !== 4) return;
  await wxkfSendMsg(env, chat, "msgmenu", { head_content: `有新消息在等你。${WX_CONT_LINE.zh}`, list: [{ type: "click", click: { id: "m|cont", content: WX_CONT.zh } }] }, { cont: true }).catch((e) => projectLog.error("wxkf tease", 126, e));
}
export async function wxkfLeft(env, chat) {
  const q = await env.RL.get(`wxkf:q:${String(chat).split("|")[1]}`, "json") || { n: 0, at: 0 };
  return Date.now() - q.at > WXKF_WINDOW ? 0 : Math.max(0, 5 - q.n);
}

// Only a newer incoming message reopens the five-reply window. A replay keeps its count.
export async function wxkfOpenWindow(env, who, sentTime) {
  const sentAt = Number(sentTime) * 1e3 || Date.now();
  const key = `wxkf:q:${who}`;
  const previous = await env.RL.get(key, "json").catch(() => null);
  if (!previous || sentAt > (previous.at || 0)) {
    await env.RL.put(key, JSON.stringify({ n: 0, at: sentAt }), { expirationTtl: 3 * 86400 });
  }
}
// long text goes in pieces under WeChat's 2048-byte limit, each counted
export async function wxkfSend(env, chat, text) {
  const enc = new TextEncoder(), pieces = [];
  let cur = "";
  for (const para of String(text).split(/\n{2,}/)) {
    const next = cur ? `${cur}\n\n${para}` : para;
    if (enc.encode(next).length <= 2e3) { cur = next; continue; }
    if (cur) pieces.push(cur);
    cur = para;
    while (enc.encode(cur).length > 2e3) { pieces.push(cur.slice(0, 600)); cur = cur.slice(600); }
  }
  if (cur) pieces.push(cur);
  for (const content of pieces) await wxkfSendMsg(env, chat, "text", { content });
}
// a menu message: lines the person taps instead of typing. A tap comes back as a text message carrying the item's id
// (wxkfOne reads it); head and items are cut to WeChat's limits.
export const wxkfCut = (s, n) => { const e = new TextEncoder(); s = String(s || ""); while (e.encode(s).length > n) s = s.slice(0, -1); return s; };
export async function wxkfMenu(env, chat, head, items, tail, welcomeCode) {
  const msgmenu = { head_content: wxkfCut(head, 1e3), list: items.slice(0, 10).map(([id, content]) => !id ? { type: "text", text: { content: wxkfCut(content, 256), no_newline: 0 } } : /^https:\/\//.test(id) ? { type: "view", view: { url: id, content: wxkfCut(content, 120) } } : { type: "click", click: { id: wxkfCut(id, 120), content: wxkfCut(content, 120) } }), ...tail ? { tail_content: wxkfCut(tail, 500) } : {} };
  if (welcomeCode) return wxkfApi(env, "kf/send_msg_on_event", { code: welcomeCode, msgtype: "msgmenu", msgmenu });
  return wxkfSendMsg(env, chat, "msgmenu", msgmenu);
}

// a picture on the web (the opening posters) as a WeChat image, uploaded once a day
export async function wxkfImageUrl(env, url) {
  const ck = `wxkf:mediau:${url.replace(/[^\w]/g, "").slice(-80)}`, c = await env.RL.get(ck);
  if (c) return c;
  const { response: r } = await fetchPublic(url, { env, signal: AbortSignal.timeout(8e3) });
  const type = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png|gif)$/.test(type)) throw new Error(`image ${r.status} ${type}`);
  const j = await wxkfApi(env, "media/upload?type=image", wxkfForm(await r.arrayBuffer(), type === "image/png" ? "poster.png" : type === "image/gif" ? "poster.gif" : "poster.jpg", type));
  if (!j.media_id) throw new Error("wxkf media: no id");
  await env.RL.put(ck, j.media_id, { expirationTtl: 2 * 86400 });
  return j.media_id;
}
function wxkfForm(buf, name, type) {
  const e = new TextEncoder(), b = new Uint8Array(buf);
  const head = e.encode(`--${WXKF_BOUNDARY}\r\nContent-Disposition: form-data; name="media"; filename="${name}"; filelength=${b.byteLength}\r\nContent-Type: ${type}\r\n\r\n`), tail = e.encode(`\r\n--${WXKF_BOUNDARY}--\r\n`);
  const out = new Uint8Array(head.length + b.length + tail.length);
  out.set(head); out.set(b, head.length); out.set(tail, head.length + b.length);
  return out;
}
// an image in KV (a rendered card or a person's photo) uploaded as temporary media: WeChat keeps it 3 days, we reuse it 2
export async function wxkfImage(env, kvKey) {
  const ck = `wxkf:media:${kvKey}`, c = await env.RL.get(ck);
  if (c) return c;
  const buf = await env.RL.get(kvKey, "arrayBuffer");
  if (!buf) throw new Error(`no image ${kvKey}`);
  const j = await wxkfApi(env, "media/upload?type=image", wxkfForm(buf, "card.jpg", "image/jpeg"));
  if (!j.media_id) throw new Error("wxkf media: no id");
  await env.RL.put(ck, j.media_id, { expirationTtl: 2 * 86400 });
  return j.media_id;
}
