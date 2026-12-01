#!/usr/bin/env node
// IM preview: the same sample turns sent through each chat app's real sender code (relink-relay/live/instant/), with
// every app's API replaced by a local stand-in that records the requests. The requests are drawn as the app shows
// them, into one HTML page. Nothing leaves this machine; the people are fictional.
//
//   node scripts/im-preview/build.mjs [out.html]      (default: im-preview.html at the repository root)
//
// What is real: which messages each app gets, in which order, with which text, pictures, menus and buttons (from the
// senders' own requests). What is drawn: the look of each app, and the pictures (placeholders, named after the card,
// photo or programme picture they stand for).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { wxkfOutbox } from "../../relink-relay/live/instant/wxkf-outbox.js";
import { wxkfSendMsg, wxkfCut } from "../../relink-relay/live/instant/wxkf.js";
import { loopOutbox, whatsappOutbox, LOOP_SEND } from "../../relink-relay/live/instant/loop.js";
import { feishuOutbox, feishuStream } from "../../relink-relay/live/instant/feishu-cards.js";
import { feishuText } from "../../relink-relay/live/instant/feishu.js";
import { dingtalkOutbox } from "../../relink-relay/live/instant/dingtalk.js";
import { sendLoopBinding } from "../../relink-relay/live/identity-im.js";
import { readPart, deckUrl } from "../../relink-relay/live/instant/parts.js";
import { textOfTurn, imMarkup, urlSpace } from "../../relink-relay/live/instant/text.js";
import { handlesLoad } from "../../relink-relay/live/handles.js";
import { SCENARIOS, DECK, PEOPLE, PHOTO_TOKEN, PROGRAMME } from "./scenarios.mjs";

const out = process.argv[2] || fileURLToPath(new URL("../../im-preview.html", import.meta.url));
// the entry's programme marker and addresses (index.js PROG_IMG / progUrl)
const PROG_IMG = /^\[\[img:\/(program\/(?:en|zh)|posters\/(?:en|zh))\/([a-z0-9-]{2,80}\.(?:jpg|png))\]\]\s*([\s\S]*)$/;
const progUrl = (m) => `https://aie.and.bot/${m[1]}/${m[2]}`;
const turnText = (parts, reply) => textOfTurn(parts, reply, PROG_IMG, progUrl);
const loopFormat = { programImage: PROG_IMG, programUrl: progUrl, turnText, markup: imMarkup, urlSpace, keep: async () => {} };
const photoUrl = (token) => `https://relink-relay.luckily-app.workers.dev/p/${token}.jpg`;

// ---------- one local world per run: KV, and every app's API answering from here ----------
function world() {
  const data = new Map([["feishu:tat", "fixture"], ["dingtalk:token", "fixture"], ["wxkf:at", "fixture"],
    ["wxkf:q:fixture-user", JSON.stringify({ n: 0, at: Date.now() })],
    [`deck:${DECK}`, JSON.stringify({ handle: "", cards: PEOPLE.map((p) => ({ handle: p.handle, name: p.name, point: p.point })) })],
    [`photo:tok:${PHOTO_TOKEN}`, PEOPLE[0].handle], [`photo:${PEOPLE[0].handle}`, new Uint8Array([1]).buffer]]);
  PEOPLE.forEach((_, i) => data.set(`deckimg:${DECK}:c${i}:jpg`, new Uint8Array([2]).buffer));
  const requests = [];
  let lastImage = null, n = 0;
  const env = {
    FEISHU_APP_ID: "fixture", FEISHU_APP_SECRET: "fixture", DINGTALK_APP_KEY: "fixture", DINGTALK_APP_SECRET: "fixture",
    WXKF_API_BASE: "https://wxkf.fixture.test", LOOP_API_KEY: "fixture",
    RL: {
      get: async (k, type) => {
        const v = data.get(k);
        if (v != null && /^(deckimg|photo):/.test(k) && type === "arrayBuffer") lastImage = k;
        return v == null ? null : type === "json" ? JSON.parse(v) : v;
      },
      put: async (k, v) => { data.set(k, v); }, delete: async (k) => { data.delete(k); },
    },
  };
  const fetch = async (address, init = {}) => {
    const url = String(address);
    if (url.startsWith("https://aie.and.bot/")) { lastImage = url; return new Response(new Uint8Array([3]), { headers: { "content-type": "image/jpeg" } }); }
    const body = typeof init.body === "string" ? safeJson(init.body) : null;
    const upload = !body && init.body != null;
    const id = upload ? `IMG:${lastImage}` : `id${++n}`;
    if (!/\/gettoken\?|oauth2\/accessToken|tenant_access_token\/internal/.test(url)) requests.push({ url, method: init.method || "GET", body, upload: upload ? lastImage : null });
    return Response.json({ code: 0, errcode: 0, msg: "ok", message_id: id, media_id: id, data: { image_key: id, card_id: `card${n}`, message_id: id }, processQueryKey: id });
  };
  return { env, requests, fetch };
}
const safeJson = (s) => { try { return JSON.parse(s); } catch { return s; } };

// ---------- each app as the IM turn drives it (index.js imTurn: the sender it picks, then part per part, then flush) ----------
const CHANNELS = [
  { id: "imessage", name: "iMessage", note: "loopOutbox（instant/loop.js）",
    run: async (env, turn) => { const box = loopOutbox(env, { kind: "loop", chat: "+15550100001" }, null, { programImage: PROG_IMG, programUrl: progUrl, turnText, markup: imMarkup, urlSpace, keep: async () => {} }); for (const p of turn.parts) await box.part(p); await box.flush(); } },
  { id: "whatsapp", name: "WhatsApp", note: "index.js imTurn 里的 WhatsApp 分支（没有自己的发送器）",
    // index.js imTurn, for loop + whatsapp: no box; a deck card or programme picture as one picture with its line,
    // anything else as text through imSend (sendLoopBinding with the conversation's channel); a menu is not shown
    run: async (env, turn) => {
      const im = { kind: "loop", chat: "+15550100002", channel: "whatsapp" };
      for (const t of turn.parts) {
        const p = readPart(t, PROG_IMG);
        if (p.kind === "deck" || p.kind === "programme") {
          const url = p.kind === "deck" ? deckUrl(p.deck, p.card) : progUrl(p.match), cap = turnText([p.caption.trim()], "") || "";
          await sendLoopBinding(env, im.chat, cap, null, [url]);
          continue;
        }
        const o = turnText([t], "");
        if (o) await sendLoopBinding(env, im.chat, o, im.channel);
      }
    } },
  { id: "imessage", name: "iMessage · 开关后", variant: true, note: "IM_PHOTO 打开：照片作为图片发出（staging 仅模拟账号）",
    run: async (env, turn) => { const box = loopOutbox(env, { kind: "loop", chat: "+15550100001" }, null, { ...loopFormat, photoUrl }); for (const p of turn.parts) await box.part(p); await box.flush(); } },
  { id: "whatsapp", name: "WhatsApp · 开关后", variant: true, note: "WA_OUTBOX + IM_PHOTO 打开：whatsappOutbox（instant/loop.js）",
    run: async (env, turn) => { const box = whatsappOutbox(env, { kind: "loop", chat: "+15550100002", channel: "whatsapp" }, null, { ...loopFormat, photoUrl }); for (const p of turn.parts) await box.part(p); await box.flush(); } },
  { id: "wxkf", name: "微信客服", note: "wxkfOutbox（instant/wxkf-outbox.js）",
    run: async (env, turn) => {
      const box = wxkfOutbox(env, { chat: "fixture-kf|fixture-user" }, async () => turn.waiting || 0, { programImage: PROG_IMG, programUrl: progUrl, turnText,
        link: (e, chat, c, mediaId) => wxkfSendMsg(e, chat, "link", { title: wxkfCut(c.title, 128), desc: wxkfCut(c.desc || "", 512), url: c.url, thumb_media_id: mediaId }) });
      for (const p of turn.parts) await box.part(p);
      if (turn.menu) box.menu(turn.menu);
      await box.flush();
    } },
  { id: "feishu", name: "飞书", note: "feishuStream（instant/feishu-cards.js），一轮一张流式卡片",
    run: async (env, turn) => {
      const im = { kind: "feishu", chat: "oc_fixture" }, zh = /[㐀-鿿]/.test(turn.parts.join(""));
      const format = { programImage: PROG_IMG, programUrl: progUrl, userAgent: "preview", turnText, sendText: feishuText };
      const box = feishuOutbox(env, im, null, format), card = await feishuStream(env, im, zh, box, format);
      card.status(zh ? "正在找人…" : "Looking…");
      for (const p of turn.parts) await card.part(p);
      await card.close();
    } },
  { id: "dingtalk", name: "钉钉", note: "dingtalkOutbox（instant/dingtalk.js）",
    run: async (env, turn) => { const box = dingtalkOutbox(env, { kind: "dingtalk", chat: "fixture", p2p: true, staff: "fixture-staff" }, { programImage: PROG_IMG, programUrl: progUrl, turnText }); for (const p of turn.parts) await box.part(p); await box.flush(); } },
  { id: "wecom", name: "企业微信", note: "imSend → wecomSend，每段一条 Markdown",
    // index.js imTurn, for wecom: no box; each part's words (turnText) as one markdown message (ContactThread.wecomSend)
    run: async (env, turn, rec) => { for (const t of turn.parts) { const o = turnText([t], ""); if (o) rec.push({ kind: "markdown", text: o }); } } },
];

// ---------- requests → what the app shows ----------
function shown(channel, requests, local) {
  const msgs = [...local];
  const cards = new Map();
  for (const r of requests) {
    const b = r.body || {};
    if (r.url === LOOP_SEND || r.url.endsWith("/message/send/")) { msgs.push({ kind: "loop", text: b.text || "", pics: b.attachments || [], subject: b.subject || "", plain: !!b.channel && channel === "imessage" }); continue; }
    if (r.url.includes("/cgi-bin/kf/send_msg")) {
      const t = b.msgtype, x = b[t];
      if (t === "text") msgs.push({ kind: "text", text: x.content });
      else if (t === "image") msgs.push({ kind: "pic", src: x.media_id });
      else if (t === "msgmenu") msgs.push({ kind: "menu", text: x.head_content, items: (x.list || []).map((i) => i.click?.content || i.text?.content || i.view?.content || ""), tail: x.tail_content || "" });
      else if (t === "link") msgs.push({ kind: "link", title: x.title, desc: x.desc, url: x.url, src: x.thumb_media_id });
      continue;
    }
    if (r.url.includes("/cardkit/v1/cards")) {
      const m = r.url.match(/\/cards(?:\/([^/?]+))?(?:\/(elements|settings))?(?:\/([^/?]+))?(?:\/(content))?/);
      const [, id, part, eid, content] = m;
      if (!id && r.method === "POST") { const d = JSON.parse(b.data); cards.set(`card${cards.size === 0 ? requests.indexOf(r) + 1 : 0}`, null); cards._last = { els: d.body.elements.map((e) => ({ ...e })) }; continue; }
      const c = cards._last;
      if (!c) continue;
      if (part === "elements" && !eid && r.method === "POST") { const els = JSON.parse(b.elements); const i = c.els.findIndex((e) => e.element_id === b.target_element_id); c.els.splice(i < 0 ? c.els.length : i, 0, ...els); }
      else if (part === "elements" && eid && content) { const e = c.els.find((x) => x.element_id === eid); if (e) e.content = b.content; }
      else if (part === "elements" && eid && r.method === "PUT") { const el = JSON.parse(b.element), i = c.els.findIndex((x) => x.element_id === eid); if (i >= 0) c.els[i] = el; }
      else if (part === "elements" && eid && r.method === "DELETE") { c.els = c.els.filter((x) => x.element_id !== eid); }
      continue;
    }
    if (r.url.includes("/im/v1/messages")) {
      const content = safeJson(b.content);
      if (b.msg_type === "interactive" && content?.type === "card") { msgs.push({ kind: "fcard", ref: cards._last }); continue; }
      if (b.msg_type === "text") msgs.push({ kind: "text", text: content.text });
      else if (b.msg_type === "image") msgs.push({ kind: "pic", src: content.image_key });
      else if (b.msg_type === "interactive") msgs.push({ kind: "fold", card: content });
      continue;
    }
    if (r.url.includes("api.dingtalk.com") && b?.msgKey) {
      const p = safeJson(b.msgParam);
      if (b.msgKey === "sampleMarkdown") msgs.push({ kind: "markdown", title: p.title, text: p.text });
      else if (b.msgKey === "sampleText") msgs.push({ kind: "text", text: p.content });
      else if (b.msgKey === "sampleImageMsg") msgs.push({ kind: "pic", src: p.photoURL });
      else msgs.push({ kind: "text", text: JSON.stringify(p) });
    }
  }
  return msgs;
}

// ---------- drawing ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function picOf(src) {
  const s = String(src || "").replace(/^IMG:/, "");
  let m = s.match(/deckimg:[a-f0-9]+:c(\d+)|\/d\/[a-f0-9]+\/[a-f0-9]+-c(\d+)\.jpg/);
  if (m) { const p = PEOPLE[+(m[1] ?? m[2])]; return `<div class="ph card"><b>人物卡</b><span>${esc(p?.name || "?")}</span><small>@${esc(p?.handle || "")}</small></div>`; }
  if (/\/p\/[a-f0-9]{16,32}\.jpg$/.test(s)) return `<div class="ph photo"><b>照片</b><span>${esc(PEOPLE[0].handle)}</span></div>`;
  if (/^photo:/.test(s)) return `<div class="ph photo"><b>照片</b><span>${esc(s.slice(6))}</span></div>`;
  m = s.match(/\/(program|posters)\/(en|zh)\/([a-z0-9-]+)\./);
  if (m) { const p = PROGRAMME[m[3]]; return `<div class="ph prog"><b>${m[1] === "posters" ? "海报" : "议程图"}</b><span>${esc(p || m[3])}</span></div>`; }
  return `<div class="ph"><b>图片</b><span>${esc(s.slice(0, 40))}</span></div>`;
}
// what each app does with marks in the text, drawn the way it shows them
const rich = (t) => esc(t).replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?]|$)/g, "$1<i>$2</i>").replace(/\n/g, "<br>");
const md = (t) => esc(t).replace(/^#{1,6}\s*(.+)$/gm, "<b class=h>$1</b>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/!\[[^\]]*\]\(([^)]+)\)/g, (_, u) => `</p>${picOf(u)}<p>`).replace(/\[([^\]]+)\]\(([^)]+)\)/g, "<u>$1</u>").replace(/^&gt;\s?(.*)$/gm, "<span class=q>$1</span>").replace(/\n/g, "<br>");
const plain = (t) => esc(t).replace(/\n/g, "<br>");
function bubble(channel, m) {
  switch (m.kind) {
    case "loop": return `<div class="msg">${m.subject ? `<div class="subj">${esc(m.subject)}</div>` : ""}${m.text ? `<p>${(channel === "imessage" && !m.plain) || channel === "wa-variant" ? rich(m.text) : plain(m.text)}</p>` : ""}${m.pics.map(picOf).join("")}</div>`;
    case "text": return `<div class="msg"><p>${plain(m.text)}</p></div>`;
    case "markdown": return `<div class="msg md">${m.title && channel === "dingtalk" ? `<div class="tail">通知标题：${esc(m.title)}</div>` : ""}<p>${md(m.text)}</p></div>`;
    case "pic": return `<div class="msg pic">${picOf(m.src)}</div>`;
    case "menu": return `<div class="msg"><p>${plain(m.text)}</p><div class="menu">${m.items.map((i) => `<span>${esc(i)}</span>`).join("")}</div>${m.tail ? `<p class="tail">${plain(m.tail)}</p>` : ""}</div>`;
    case "link": return `<div class="msg link">${picOf(m.src)}<div><b>${esc(m.title)}</b><small>${esc(m.desc)}</small></div></div>`;
    case "fcard": return `<div class="msg fcard">${(m.ref?.els || []).map((e) => e.tag === "markdown" ? `<p>${md(String(e.content || "").replace(/<font[^>]*>|<\/font>/g, ""))}</p>` : e.tag === "img" ? picOf(e.img_key) : e.tag === "img_combination" ? `<div class="grid">${e.img_list.map((x) => picOf(x.img_key)).join("")}</div>` : e.tag === "button" ? `<span class="btn">${esc(e.text?.content)}</span>` : "").join("")}</div>`;
    case "fold": return `<div class="msg fcard">${(m.card.elements || []).map((e) => e.tag === "markdown" ? `<p>${md(e.content)}</p>` : e.tag === "div" ? `<p>${plain(e.text?.content)}</p>` : e.tag === "img" ? picOf(e.img_key) : e.tag === "action" ? e.actions.map((a) => `<span class="btn">${esc(a.text?.content)}</span>`).join("") : "").join("")}</div>`;
    default: return "";
  }
}

const rows = [];
const realFetch = globalThis.fetch;
const realError = console.error;
for (const sc of SCENARIOS) {
  const cells = [];
  for (const ch of CHANNELS) {
    const w = world(), local = [];
    globalThis.fetch = w.fetch;
    const errors = [];
    console.error = (...a) => errors.push(a.join(" "));
    await handlesLoad(w.env, true);
    try { await ch.run(w.env, sc, local); } catch (e) { errors.push(String(e?.message || e)); }
    console.error = realError;
    const msgs = shown(ch.variant && ch.id === "whatsapp" ? "wa-variant" : ch.id, w.requests, local);
    cells.push({ ch, msgs, errors });
  }
  rows.push({ sc, cells });
}
globalThis.fetch = realFetch;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IM 消息预览</title><style>
:root{--ink:#18263A;--slate:#56657A;--rule:#D5DCE6;--paper:#F5F7FA;--sans:"PingFang SC","Hiragino Sans GB","Noto Sans SC",system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.6 var(--sans)}
header{padding:32px 28px 8px;max-width:1500px;margin:0 auto}h1{font-size:28px;margin:0 0 8px}header p{color:var(--slate);margin:4px 0;max-width:90ch}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0}nav a{font-size:13px;text-decoration:none;color:#12707E;background:#fff;border:1px solid var(--rule);border-radius:14px;padding:2px 12px}
section{max-width:1500px;margin:28px auto 0;padding:0 28px}
h2{font-size:19px;margin:0 0 4px}.desc{color:var(--slate);margin:0 0 12px}
.row{display:grid;grid-template-columns:repeat(8,minmax(200px,1fr));gap:12px;overflow-x:auto;padding-bottom:6px}
.app{border-radius:14px;overflow:hidden;border:1px solid var(--rule);background:#fff;display:flex;flex-direction:column;min-height:240px}
.bar{padding:8px 12px;font-weight:600;font-size:13px;display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--rule)}
.bar small{font-weight:400;color:var(--slate)}
.chat{padding:10px;display:flex;flex-direction:column;gap:8px;flex:1}
.msg{max-width:94%;border-radius:12px;padding:8px 10px;align-self:flex-start;word-break:break-word}
.msg p{margin:0}.msg p+p{margin-top:6px}.msg .ph{margin-top:6px}.msg.pic{padding:4px}.msg.pic .ph{margin:0}
.subj{font-weight:700;margin-bottom:2px}
.ph{width:150px;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:2px;font-size:12px;border:1px dashed rgba(0,0,0,.25)}
.ph b{font-size:11px;opacity:.7}.ph span{font-weight:600;font-size:13px}.ph small{opacity:.7}
.ph.card{height:180px;background:linear-gradient(160deg,#E3F1F2,#fff)}.ph.photo{height:110px;background:#FBF1DF}.ph.prog{height:120px;background:#ECE9F5}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px}.grid .ph{width:auto;height:110px;margin:0}
.menu{display:flex;flex-direction:column;margin-top:6px;border-top:1px solid rgba(0,0,0,.08)}.menu span{color:#576B95;padding:4px 0;border-bottom:1px solid rgba(0,0,0,.06)}
.tail{color:var(--slate);font-size:12px;margin-top:4px}
.link{display:flex;gap:8px;align-items:center}.link .ph{width:60px;height:60px;margin:0}.link b{display:block}.link small{color:var(--slate)}
.btn{display:inline-block;margin:6px 6px 0 0;padding:3px 10px;border-radius:6px;border:1px solid #3370FF;color:#3370FF;font-size:12px}
.h{display:block}.q{display:block;border-left:3px solid #ccc;padding-left:6px;color:#666}
.app.imessage .bar{background:#F2F2F7}.app.imessage .msg{background:#E9E9EB}
.app.whatsapp .bar{background:#075E54;color:#fff}.app.whatsapp .bar small{color:#cde}.app.whatsapp .chat{background:#ECE5DD}.app.whatsapp .msg{background:#fff}
.app.wxkf .bar{background:#EDEDED}.app.wxkf .chat{background:#EDEDED}.app.wxkf .msg{background:#fff;border-radius:6px}
.app.feishu .bar{background:#F5F6F7}.app.feishu .msg{background:#F5F6F7}.app.feishu .fcard{background:#fff;border:1px solid #DEE0E3;width:94%}
.app.dingtalk .bar{background:#F2F5F9}.app.dingtalk .msg{background:#E8F2FF}
.app.wecom .bar{background:#F7F7F7}.app.wecom .msg{background:#F0F4FA}
.app.variant{outline:3px solid #9A6412;outline-offset:-3px}.app.variant .bar::after{content:"实验";font-size:11px;color:#9A6412;margin-left:6px}
.count{font-size:12px;color:var(--slate);padding:6px 12px;border-top:1px solid var(--rule)}
.err{color:#A3313F;font-size:12px;padding:0 12px 8px}
footer{max-width:1500px;margin:36px auto 60px;padding:16px 28px 0;color:var(--slate);font-size:13px;border-top:1px solid var(--rule)}
footer li{margin:3px 0}
</style></head><body>
<header><h1>IM 消息预览</h1>
<p>同样的回复，经各渠道<b>当前的真实发送代码</b>发出后，用户在各 App 里看到的样子。每一格的消息、顺序、文字、图片、菜单和按钮都来自发送代码实际发出的请求；外观和图片是示意。</p>
<p>带橙色边框的两列是开关打开后的效果（IM_PHOTO、WA_OUTBOX，staging 只对模拟账号生效，生产未开），其余是当前线上的效果。</p>
<p>生成于 ${esc(new Date().toISOString().slice(0, 16).replace("T", " "))} UTC · 复跑：<code>node scripts/im-preview/build.mjs</code> · 人物均为虚构</p>
<nav>${rows.map((r, i) => `<a href="#s${i}">${esc(r.sc.title)}</a>`).join("")}</nav></header>
${rows.map((r, i) => `<section id="s${i}"><h2>${esc(r.sc.title)}</h2><p class="desc">${esc(r.sc.desc)}</p><div class="row">${r.cells.map((c) => `<div class="app ${c.ch.id}${c.ch.variant ? " variant" : ""}"><div class="bar">${esc(c.ch.name)}<small>${c.msgs.length} 条消息</small></div><div class="chat">${c.msgs.map((m) => bubble(c.ch.variant && c.ch.id === "whatsapp" ? "wa-variant" : c.ch.id, m)).join("") || `<p class="desc">（什么都没发）</p>`}</div>${c.errors.length ? `<div class="err">${c.errors.map(esc).join("<br>")}</div>` : ""}<div class="count">${esc(c.ch.note)}</div></div>`).join("")}</div></section>`).join("")}
<footer><b>这张预览不包括的</b><ul>
<li>主动推送（推荐卡、连接请求）：它们走 ContactThread.connSend，在持久对象里，没有接进这张预览。</li>
<li>议程命令：“看议程”走 agendaSend，飞书和钉钉各有专门的卡片。这里的“议程图”场景是回答里带议程图片的普通一轮。</li>
<li>时间：这里假设一轮的各段几乎同时到达。真实回答边想边发，iMessage、微信客服、钉钉会把先写好的第一段提前单独发出，所以实际消息条数可能多一两条。</li>
<li>各 App 的真实排版（字体、气泡、卡片样式、Markdown 支持程度）以实机为准。</li>
</ul></footer></body></html>`;
writeFileSync(out, html);
console.log(`wrote ${out}: ${rows.length} turns x ${CHANNELS.length} apps`);
for (const r of rows) console.log(`  ${r.sc.title}: ${r.cells.map((c) => `${c.ch.name} ${c.msgs.length}${c.errors.length ? "!" : ""}`).join(", ")}`);
