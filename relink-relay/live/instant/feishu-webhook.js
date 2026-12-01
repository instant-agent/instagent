import { receiveOnce } from "./inbound-receipt.js";
import { feishuLang } from "./im-lang.js";
import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/feishu-webhook.js");
// Feishu request-mode callbacks and document import. Conversation, identity and
// staging operations are supplied by the relay at its Worker entry.
import { secretEqual } from "../identity-im.js";
import { feishuApi, feishuMsg, feishuReact, feishuApp, feishuAppOf, feishuBind, withFeishuApp, feishuImageUrl } from "./feishu.js";
import { gifTest, GIF_TEST_URL } from "./gif-test.js";

// url.preview.get: what a link to aie.and.bot shows in Feishu for people in the app's scope (a title and a small card).
// Answered at once from the path alone (3 s limit); the token after # is never read. Logged with whether the viewer is
// from another organisation, to learn if previews reach attendees at all.
function feishuPreview(b, json) {
  const h = b.header || {}, ev = b.event || {}, url = String(ev.context?.url || "");
  let u = null;
  try { u = new URL(url); } catch {}
  const p = u?.pathname || "/";
  projectLog.log("feishu preview", 16, JSON.stringify({ host: u?.host, path: p.split("/").slice(0, 3).join("/"), scene: ev.host, other_org: !!ev.operator?.tenant_key && ev.operator.tenant_key !== h.tenant_key }));
  const lab = u?.host === "lab.and.bot", nr = /(^|\.)neu\.rip$/.test(String(u?.host || ""));
  const [zt, et, line] = p.startsWith("/review") || p.startsWith("/join/review")
    ? ["两分钟确认一下", "Two minutes to check", "看看网络怎么理解你：你的出发点、手上在做的事、想找的人。哪里不对，直接改。"]
    : p.startsWith("/bind") ? ["连接你的账号", "Connect your account", "把这个聊天账号连到你在网络里的身份。"]
    : p.startsWith("/program") ? ["议程", "Programme", "每个会场正在讲什么、接下来是谁。"]
    : lab ? ["and.bot", "and.bot", "一张网络：说出你想认识谁，它替你去找。"]
    // neu.rip is NeurIPS 2026's (11-29: its links previewed as "AIE Shanghai 网络")
    : nr ? ["NeurIPS 2026 网络", "NeurIPS 2026 network", "和 NeurIPS 2026 的作者、参会者互相找到。"]
    : ["AIE Shanghai 网络", "AIE Shanghai network", "和 AIE Shanghai 的讲者、参会者互相找到。"];
  const tag = lab ? "and.bot" : nr ? "neu.rip" : "AIE Shanghai";
  return json({
    inline: { i18n_title: { zh_cn: `${zt} · ${tag}`, en_us: `${et} · ${tag}` } },
    card: { type: "raw", data: { config: { wide_screen_mode: true },
      header: { template: lab ? "grey" : "red", title: { tag: "plain_text", content: zt, i18n: { zh_cn: zt, en_us: et } } },
      elements: [{ tag: "div", text: { tag: "plain_text", content: line } },
        { tag: "action", actions: [{ tag: "button", type: "primary", text: { tag: "plain_text", content: "打开" }, url }] }] } }
  });
}

// an event body sent with an Encrypt Key: AES-256-CBC, key = SHA-256(encrypt key), IV = the first 16 bytes
async function feishuDecrypt(keyStr, enc) {
  const raw = Uint8Array.from(atob(enc), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyStr)), { name: "AES-CBC" }, false, ["decrypt"]);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-CBC", iv: raw.slice(0, 16) }, key, raw.slice(16))));
}
// a Feishu / Lark cloud doc dropped into the chat (10-28): read with the app's own token and put, as text, into the
// person's join draft (andbot-join /join/api/im/text, made on first use). Needs the scopes docx:document:readonly and
// wiki:wiki:readonly, and the app must have been given access to the doc; without it, one line on how to give it.
const FEISHU_DOC = /https?:\/\/[\w.-]*(?:feishu\.cn|larksuite\.com|larkoffice\.com)\/(docx|wiki|docs|doc|sheets|base|mindnotes|file|slides)\/([A-Za-z0-9]{8,})/g;
function feishuDocLinks(s) {
  const out = new Map();
  for (const m of String(s || "").matchAll(FEISHU_DOC)) if (!out.has(m[2])) out.set(m[2], { kind: m[1], token: m[2], url: m[0] });
  return [...out.values()].slice(0, 5);
}
async function feishuDocRead(env, d) {
  let kind = d.kind, token = d.token, title = "";
  if (kind === "wiki") {
    const n = (await feishuApi(env, `/wiki/v2/spaces/get_node?token=${token}&obj_type=wiki`)).node || {};
    kind = n.obj_type; token = n.obj_token; title = n.title || "";
  }
  if (kind !== "docx") return { unsupported: kind || "?" };
  if (!title) title = (await feishuApi(env, `/docx/v1/documents/${token}`)).document?.title || "";
  const text = String((await feishuApi(env, `/docx/v1/documents/${token}/raw_content?lang=0`)).content || "").trim();
  return { title, text };
}
async function feishuDocIngest(env, im, who, docs, { hourly, imContact, imSend }) {
  if (!await hourly(env, `feishu:${who}`, 40)) return imSend(env, im, "这个小时消息太多了，稍后再试。");
  const context = await imContact(env, "feishu", who, im);
  if (!context) return imSend(env, im, "这个入口的身份暂时无法验证，请稍后再试。");
  const contact = context.contact;
  const cfg = await env.RL.get(im.app ? `imcfg:feishu:${im.app}` : "imcfg:feishu", "json").catch(() => null);
  const app = feishuApp(env, feishuAppOf(im))?.name || "AIEsh Network", lines = [];
  const mark = (o) => im.msg ? env.RL.put(`feishu:docmsg:${im.msg}`, JSON.stringify({ url: docs[0]?.url || "", ...o }), { expirationTtl: 2 * 86400 }).catch(() => {}) : null;
  await mark({ state: "reading" });
  for (const d of docs) {
    let r;
    try { r = await feishuDocRead(env, d); }
    catch (e) {
      const m = String(e?.message || e);
      projectLog.error("feishu doc", 74, d.kind, m);
      await env.RL.put("feishu:docerr", JSON.stringify({ at: new Date().toISOString(), kind: d.kind, url: d.url, err: m }), { expirationTtl: 14 * 86400 }).catch(() => {});
      const denied = / (?:400|403|404) | (?:1770032|1770002|131006|131005|91204|91403|99991672|99991679) /.test(m + " ");
      // not ours to open (often another organisation's doc): hand the link to the join cloud reader, which reads it
      // as a visitor would if it is public, drills into the same wiki space, and logs a miss if it is not
      let q = null;
      if (denied && env.JOIN && env.JOIN_CLAIM_KEY) {
        try {
          q = await env.JOIN.fetch(new Request("https://join/join/api/im/text", { method: "POST", headers: { "content-type": "application/json", "x-claim-key": env.JOIN_CLAIM_KEY },
            body: JSON.stringify({ contact, channel: "feishu", node: cfg?.node || "", links: [d.url] }) })).then((x) => x.json());
        } catch (e) { projectLog.error("feishu doc link", 84, e); }
      }
      lines.push(q && !q.error
        ? `收到，这份文档我从网页上去读，同一知识库里你的其他文档也会一起读，几分钟后放进你的资料。要是没设成「互联网上获得链接的人可阅读」，就在「…」→「更多」→「添加文档应用」里加上 ${app}，再发一次。`
        : denied ? `这份文档我还没有阅读权限。在文档右上角「…」→「更多」→「添加文档应用」里加上 ${app}，再发一次链接。` : "这份文档暂时读不了，稍后再发一次。");
      continue;
    }
    if (r.unsupported) { lines.push("表格、多维表格、旧版文档这类飞书文件还读不了，可以导出成 PDF 或 Word 发过来。"); continue; }
    const name = r.title || "飞书文档";
    if (!r.text) { lines.push(`《${name}》里没有读到文字。`); continue; }
    let j = null;
    if (env.JOIN && env.JOIN_CLAIM_KEY) {
      try {
        j = await env.JOIN.fetch(new Request("https://join/join/api/im/text", { method: "POST", headers: { "content-type": "application/json", "x-claim-key": env.JOIN_CLAIM_KEY },
          body: JSON.stringify({ contact, channel: "feishu", node: cfg?.node || "", label: name, text: `${name}\n${d.url}\n\n${r.text}` }) })).then((x) => x.json());
      } catch (e) { projectLog.error("feishu doc join", 99, e); }
    }
    lines.push(j && !j.error ? `读到了《${name}》，约 ${r.text.length} 字，已放进你的资料。` : `读到了《${name}》，但存进资料时出错了，稍后再发一次。`);
    if (j && !j.error) await mark({ state: "in", title: name });
  }
  if (lines.length) await imSend(env, im, lines.join("\n"));
}
// POST /feishu: the app's event subscription (request URL mode). Acked at once; the turn runs in the contact's queue.
// a Feishu message event saying `text` instead (the test environment's "新用户" on entering), decrypted, for testFwd
function feishuSays(b, text) {
  const nb = structuredClone(b);
  nb.event.message = { ...nb.event.message, message_type: "text", content: JSON.stringify({ text }) };
  return nb;
}
export async function feishuWebhook(req, env, ctx, deps, key = "") {
  const app = feishuApp(env, key);
  if (!app || key && !(app.id && app.secret && app.verify)) return deps.json({ error: "not_found" }, 404);
  return withFeishuApp(app.key, () => feishuEvent(req, env, ctx, deps, app));
}
async function feishuEvent(req, env, ctx, deps, app) {
  const { json, talkCardAction, entryWelcome, welcomeElements, staging } = deps;
  // the path a test contact's event is handed on at (the same app's own path in the test environment)
  const path = app.key ? `/feishu/${app.key}` : "/feishu";
  // the body as it came, for handing a test contact's event to the test environment as is
  const raw = await req.text();
  let b = null;
  try { b = JSON.parse(raw); } catch {}
  if (b?.encrypt) {
    if (!app.encrypt) return json({ error: "encrypt key not set" }, 400);
    b = await feishuDecrypt(app.encrypt, b.encrypt).catch(() => null);
  }
  if (!b) return json({ error: "bad_request" }, 400);
  const token = b.token || b.header?.token;
  if ((env.IDENTITY && !app.verify) || (app.verify && !await secretEqual(token, app.verify))) return json({ error: "unauthorized" }, 401);
  if (b.type === "url_verification") return json({ challenge: b.challenge });
  const h = b.header || {}, ev = b.event || {}, msg = ev.message || {};
  // another app's path takes only that app's events
  if (app.key && h.app_id && h.app_id !== app.id) return json({ error: "unauthorized" }, 401);
  // an app whose chats all live in the test environment (FEISHU_APP_ENV_<KEY> = "staging"; 11-30, instagent's "a network":
  // the NeurIPS people are all on staging, as wxkf's imcfg env "staging"): every event goes on there as it came
  if (env.STAGING && app.key && app.env === "staging") return staging.forward(env, path, raw, { "content-type": "application/json" });
  if (h.event_type === "url.preview.get") return feishuPreview(b, json);
  if (h.event_type === "card.action.trigger") {
    const op = String(ev.operator?.open_id || "");
    if (env.STAGING && op && await env.RL.get(`testenv:feishu:${op}`)) return staging.forward(env, path, raw, { "content-type": "application/json" });
    return talkCardAction(req, env, ctx, b);
  }
  // someone opened the bot's chat (11-02, im.chat.access_event.bot_p2p_chat_entered_v1): the welcome card at once, the
  // first time only and only for someone who has not written to it before, so a person who scanned straight into Feishu
  // sees the shortcuts before typing anything
  if (h.event_type === "im.chat.access_event.bot_p2p_chat_entered_v1") {
    const who = String(ev.operator_id?.open_id || ""), chat = String(ev.chat_id || "");
    if (!who || !chat || ev.last_message_create_time) return json({});
    if (env.STAGING && await env.RL.get(`testenv:feishu:${who}`)) return json({});
    const im = feishuBind(env, { kind: "feishu", chat }, h, who);
    ctx.waitUntil(entryWelcome(env, "feishu", who, im, (W) => feishuMsg(env, im, "interactive", { config: { wide_screen_mode: true, enable_forward: true },
      elements: welcomeElements(W) })).catch((e) => projectLog.error("feishu entry", 143, e)));
    return json({});
  }
  // a reaction on a message (11-03, im.message.reaction.created_v1 / deleted_v1): logged without user ids; a test contact's
  // goes to the test environment as is, where it becomes a line in the record; production does nothing more with it yet
  if (h.event_type === "im.message.reaction.created_v1" || h.event_type === "im.message.reaction.deleted_v1") {
    projectLog.log("feishu reaction", 149, JSON.stringify({ event_type: h.event_type, message_id: ev.message_id, emoji_type: ev.reaction_type?.emoji_type, operator_type: ev.operator_type }));
    const who = String(ev.user_id?.open_id || "");
    if (env.STAGING && who && await env.RL.get(`testenv:feishu:${who}`)) return staging.forward(env, path, raw, { "content-type": "application/json" });
    return json({});
  }
  if (h.event_type !== "im.message.receive_v1" || ev.sender?.sender_type !== "user") return json({});
  if (msg.chat_type === "p2p" && app.id && app.verify && h.app_id && h.app_id !== app.id) return json({ error: "unauthorized" }, 401);
  try {
    await receiveOnce(env, h.event_id && `feishu:ev:${h.event_id}`, 86400, () => feishuMessage(env, ctx, deps, b, raw, path));
    return json({});
  } catch (e) {
    projectLog.error("feishu in", 208, e);
    return json({ error: "not_queued" }, 503);
  }
}
async function feishuMessage(env, ctx, deps, b, raw, path = "/feishu") {
  const { imSend, imEnqueue, staging } = deps;
  const h = b.header || {}, ev = b.event, msg = ev.message || {};
  const im = { kind: "feishu", chat: String(msg.chat_id || ""), msg: String(msg.message_id || ""), ...msg.parent_id ? { threadRef: String(msg.parent_id) } : {}, t: { sent: Number(msg.create_time || h.create_time) || 0, hook: Date.now() } };
  const who = String(ev.sender?.sender_id?.open_id || "");
  if (!im.chat || !who) return;
  // their Feishu client's language, for when their words do not settle it (im-lang.js)
  const fl = feishuLang(msg);
  if (fl) im.lang = fl;
  im.privateUser = null;
  feishuBind(env, im, h, msg.chat_type === "p2p" ? who : null);
  if (im.bindingContext) im.privateUser = who;
  let c = {};
  try { c = JSON.parse(msg.content || "{}"); } catch {}
  let text = msg.message_type === "text" ? String(c.text || "") : msg.message_type === "post" ? [c.title, ...(c.content || []).flat().filter((x) => x.tag === "text" || x.tag === "a").map((x) => x.text)].filter(Boolean).join(" ") : "";
  text = text.replace(/@_user_\d+|@_all/g, "").trim().slice(0, 500);
  if (env.STAGING) {
    const t = await staging.select(env, "feishu", who, text);
    // test:<code> with a hand code beside it (the test page's way out, 11-02) goes on to the test environment
    if (t.bad) return imSend(env, im, staging.invalidCodeLine(await staging.language(env, who, "")));
    if ((t.entered && !(t.rest || "").toUpperCase().match(staging.handCode)) || t.left) {
      if (!t.left) {
        const forwarded = await staging.forward(env, path, JSON.stringify(feishuSays(b, t.rest || "新用户")), { "content-type": "application/json" });
        if (!forwarded.ok) return forwarded;
      }
      return imSend(env, im, staging.statusLine(t.left, await staging.language(env, who, text)));
    }
    if (t.on) return staging.forward(env, path, raw, { "content-type": "application/json" });
  }
  if (gifTest(env, text)) return feishuMsg(env, im, "image", { image_key: await feishuImageUrl(env, GIF_TEST_URL, "relink-relay") });
  // a cloud doc link (in any message type) is material for the person's own bot; a question beside it still gets a turn
  const docs = feishuDocLinks(msg.content || "");
  if (docs.length) {
    if (env.IDENTITY && !im.bindingContext) return imSend(env, im, "个人资料请发到与机器人的私聊，群聊不能录入或绑定个人 bot。");
    const rest = text.replace(FEISHU_DOC, "").replace(/\s+/g, " ").trim();
    // Reading a remote document is the existing background import. Its own
    // completion message follows separately from admission of this event.
    ctx.waitUntil(feishuDocIngest(env, im, who, docs, deps)
      .then(() => rest.length > 30 ? imEnqueue(env, "feishu", who, rest, im) : null)
      .catch(e => projectLog.error("feishu doc in", 194, e)));
    return;
  }
  // a reply to a doc they forwarded (11-01): the doc is in the quoted message, not in the text, so say which one
  if (text && msg.parent_id) {
    const q = await env.RL.get(`feishu:docmsg:${msg.parent_id}`, "json").catch(() => null);
    if (q) text += q.state === "in" ? `\n（这句是回复我转发的飞书文档《${q.title}》，它已经收进我的资料）` : "\n（这句是回复我转发的那份飞书文档，它还在读）";
  }
  if (!text) return imSend(env, im, "目前只看得懂文字消息。");
  ctx.waitUntil(feishuReact(env, im, text).catch((e) => projectLog.error("feishu react", 205, e)));
  await imEnqueue(env, "feishu", who, text, im);
}
