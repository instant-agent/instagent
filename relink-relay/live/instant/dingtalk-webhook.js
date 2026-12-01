import { receiveOnce } from "./inbound-receipt.js";
import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/dingtalk-webhook.js");
import { secretEqual } from "../identity-im.js";
import { dingtalkSign, dingtalkApi, dingtalkMsg, dingtalkToken, dingtalkImage, dingtalkReact, dingtalkApp, dingtalkAppOf, withDingtalkApp, dtToKey } from "./dingtalk.js";
import { gifTest, GIF_TEST_URL } from "./gif-test.js";

// ---------- DingTalk (11-02): an internal app's robot in HTTP mode, POST /dingtalk ----------
// Each call is signed: headers timestamp + sign = base64(HmacSHA256(timestamp + "\n" + secret)) with the app's secret,
// refused after an hour. A reply goes to the message's sessionWebhook while it lasts (~90 min), then through the robot API
// (by staff id in a private chat, by conversation in a group). Secrets: DINGTALK_APP_KEY (Client ID, also the robotCode),
// DINGTALK_APP_SECRET. Buttons on an action card are dtmd:// links that send their words back as the person's message.
export async function dingtalkWebhook(req, env, ctx, deps) {
  const { json } = deps;
  if (!env.DINGTALK_APP_KEY || !env.DINGTALK_APP_SECRET) return json({ error: "not configured" }, 503);
  // DingTalk checks the address with a plain call when the robot is saved: anything not signed by the app gets a bare 200
  // and is not read, so the check passes and nothing unsigned reaches a turn
  const ts = req.headers.get("timestamp") || "", sign = req.headers.get("sign") || "";
  if (req.method !== "POST" || !/^\d{13}$/.test(ts) || Math.abs(Date.now() - Number(ts)) > 36e5 || !await secretEqual(sign, await dingtalkSign(env.DINGTALK_APP_SECRET, ts))) return json({});
  let b = null;
  try { b = JSON.parse(await req.text()); } catch {}
  if (!b) return json({ error: "bad_request" }, 400);
  if (b.robotCode && b.robotCode !== env.DINGTALK_APP_KEY) return json({ error: "unauthorized" }, 401);
  try { await dingtalkIn(env, b, deps); return json({}); }
  catch (e) { projectLog.error("dingtalk in", 22, e); return json({ error: "not_queued" }, 503); }
}
// one robot message, from HTTP mode or an app's Stream connection (key: the app it came for, "" for the default one)
export async function dingtalkIn(env, b, deps, key = "") {
  const app = dingtalkApp(env, key);
  if (!app || b.robotCode && b.robotCode !== app.id) return;
  return withDingtalkApp(app.key, () => receiveOnce(env, b.msgId && `dingtalk:msg:${b.msgId}`, 86400, () => dingtalkMessage(env, b, deps, app)));
}
async function dingtalkMessage(env, b, { imSend, imEnqueue, welcomeHead, welcomeCard, staging }, app) {
  const who = String(b.senderStaffId || b.senderId || ""), p2p = String(b.conversationType) === "1";
  const im = { kind: "dingtalk", chat: String(b.conversationId || ""), msg: String(b.msgId || ""), p2p, staff: String(b.senderStaffId || ""),
    hook: /^https:\/\/[a-z0-9.-]+\.dingtalk\.com\//.test(b.sessionWebhook || "") ? b.sessionWebhook : "", hookUntil: Number(b.sessionWebhookExpiredTime) || 0,
    name: String(b.senderNick || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40), t: { sent: Number(b.createAt) || 0, hook: Date.now() } };
  if (!im.chat || !who) return;
  // the robot's own DingTalk id (chatbotUserId), kept per app, for a link that opens its chat
  // (dingtalk://dingtalkclient/action/jumprobot?dingtalkid=…, 11-30: neu.rip's button); shown by /dingtalk/status
  if (b.chatbotUserId) { const bk = app.key ? `dingtalk:robotid:${app.key}` : "dingtalk:robotid"; if (await env.RL.get(bk) !== b.chatbotUserId) await env.RL.put(bk, String(b.chatbotUserId)).catch(() => {}); }
  // an app whose chats all live in the test environment (DINGTALK_APP_ENV_<KEY> = "staging"; 11-30, instagent's "a network":
  // the NeurIPS people are all on staging, as Feishu's FEISHU_APP_ENV_<KEY>): production hands every message on as it came
  if (env.STAGING && app.key && app.env === "staging") return staging.forward(env, "/testenv/dingtalk", JSON.stringify({ ...b, __app: app.key }), { "content-type": "application/json" });
  if (app.key) im.app = app.key;
  await env.RL.put(dtToKey(im.chat, app.key), JSON.stringify({ p2p, staff: im.staff, ...app.key ? { app: app.key } : {} }), { expirationTtl: 180 * 86400 });
  if (p2p && im.staff) im.bindingContext = { provider: "dingtalk", scope: `${app.id}:${b.chatbotCorpId || b.senderCorpId || ""}`, subject: im.staff };
  let text = (b.msgtype === "text" ? String(b.text?.content || "") : b.msgtype === "richText" ? (b.content?.richText || []).map((x) => x.text || "").join("") : "").trim().slice(0, 500);
  // the test environment (11-03, the AIE testers: DingTalk was the one chat app where test:<code> did nothing): production
  // hands a marked contact's frames to it as they came (POST /testenv/dingtalk) and it answers with the borrowed robot;
  // entering starts them over as someone new there, as on the other channels
  if (env.STAGING) {
    const t = await staging.select(env, "dingtalk", who, text);
    if (t.bad) return imSend(env, im, staging.invalidCodeLine(await staging.language(env, who, "")));
    if (t.on) {
      const fb = { ...t.entered ? { ...b, msgtype: "text", text: { content: t.rest || "新用户" } } : b, ...app.key ? { __app: app.key } : {} };
      const r = await staging.forward(env, "/testenv/dingtalk", JSON.stringify(fb), { "content-type": "application/json" });
      if (!r.ok || !t.entered) return r;
    }
    if (t.entered || t.left) return imSend(env, im, staging.statusLine(t.left, await staging.language(env, who, text)));
  }
  // a quoted reply (引用, 11-03): DingTalk sends the quoted message under text.repliedMsg; its words go along, as Feishu's do
  // (a reaction sends nothing at all: DingTalk has no such event for a robot)
  const rq = b.text?.isReplyMsg && b.text.repliedMsg;
  if (text && rq) {
    const said = String(rq.content?.text || "").replace(/\s+/g, " ").trim().slice(0, 300), mine = rq.senderId && rq.senderId === b.chatbotUserId;
    // no message ids from the robot API: the network's quoted words say whom it was about (11-05, aboutReply)
    im.quote = { said, mine: !!mine, pic: rq.msgType === "picture" };
    text += said ? `\n（这句是回复${mine ? "我之前说的" : "这条"}：「${said}」）` : `\n（这句是回复${mine ? "我之前发的" : "之前的"}一条${rq.msgType === "picture" ? "图片" : "消息"}）`;
  }
  // 测试入群欢迎: what someone who just joined the organisation gets (the greeting by the robot API), sent to the asker only
  if (p2p && im.staff && /^测试入群欢迎$/.test(text)) {
    await dingtalkApi(env, im, "sampleText", { content: welcomeHead() });
    return dingtalkMsg(env, { ...im, hook: "" }, "actionCard", welcomeCard(true));
  }
  // anything but plain text, and a text with a DingTalk doc link (11-03, the user: "钉钉文档转入能不能解析"): its shape is kept
  // two days without who sent it, to learn what a shared doc arrives as; pictures and PDFs are read, as WeChat's are
  if (b.msgtype !== "text" || /alidocs|\.dingtalk\.com\/(?:i|doc)/i.test(text)) await dingtalkKeep(env, b).catch(() => {});
  const ct = typeof b.content === "string" ? (() => { try { return JSON.parse(b.content); } catch { return {}; } })() : b.content || {};
  const codes = b.msgtype === "picture" || b.msgtype === "file" ? [ct.downloadCode || ct.pictureDownloadCode]
    : b.msgtype === "richText" ? (ct.richText || []).map((x) => x.downloadCode || x.pictureDownloadCode) : [];
  // a shared DingTalk doc (an interactiveCard with the doc's link, or the link pasted): its text, read as the person who
  // shared it (their unionId as operator), so only what they can open; the link alone when it cannot be read
  const doc = b.msgtype === "interactiveCard" ? (String(ct.biz_custom_action_url || "").match(DT_DOC) || [""])[0] : (text.match(DT_DOC) || [""])[0];
  if (doc) {
    const d = await dingtalkDoc(env, b, doc).then((x) => (dingtalkNote(env, `doc ok ${x.body.length} chars`), x)).catch((e) => (projectLog.error("dingtalk doc", 79, e), dingtalkNote(env, `doc ${String(e?.message || e)}`), null));
    const head = `（分享了一篇钉钉文档${d?.title ? `「${d.title}」` : ""}：${doc}`;
    const said = d?.body ? `${head}，内容如下）\n${d.body}` : `${head}，内容这边读不出来）`;
    text = b.msgtype === "interactiveCard" ? said : `${text}\n${said}`;
  }
  const att = [];
  for (const [i, code] of codes.filter(Boolean).slice(0, 2).entries()) {
    const key = await dingtalkFile(env, code, `${b.msgId || Date.now()}-${i}`, b.msgtype === "file" ? String(ct.fileName || "") : "").catch((e) => (projectLog.error("dingtalk file", 86, e), ""));
    if (key) att.push(key);
  }
  if (b.msgtype === "file" && !att.length && ct.fileName) text = `（发来一个文件「${String(ct.fileName).slice(0, 80)}」，内容这边读不出来）`;
  if (gifTest(env, text)) return dingtalkImage(env, im, GIF_TEST_URL);
  if (text || att.length) {
    // the reaction goes on beside the turn, not before it (react-pick.js)
    const rx = dingtalkReact(env, im, text || (b.msgtype === "picture" ? "(a picture)" : "(a file)")).catch((e) => projectLog.error("dingtalk react", 89, e));
    const r = await imEnqueue(env, "dingtalk", who, text, att.length ? { ...im, attachments: att } : im);
    await rx;
    return r;
  }
  return imSend(env, im, "目前只看得懂文字、图片和 PDF。");
}
// a picture or file someone sent the robot: its bytes, by the download code DingTalk gives the robot, kept a day for the reader
async function dingtalkFile(env, code, id, name) {
  if (name && !/\.(pdf|png|jpe?g|gif|webp)$/i.test(name)) throw new Error(`not read: ${name.split(".").pop()}`);
  const r = await fetch("https://api.dingtalk.com/v1.0/robot/messageFiles/download", { method: "POST", headers: { "content-type": "application/json", "x-acs-dingtalk-access-token": await dingtalkToken(env) }, body: JSON.stringify({ downloadCode: code, robotCode: dingtalkApp(env, dingtalkAppOf())?.id }) });
  const d = await r.json().catch(() => ({}));
  if (!d.downloadUrl) throw new Error(`messageFiles/download ${r.status} ${d.code || ""} ${String(d.message || "").slice(0, 120)}`);
  const f = await fetch(d.downloadUrl);
  let type = (f.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (/\.pdf$/i.test(name)) type = "application/pdf";
  else if (!type.startsWith("image/")) type = name ? `image/${name.split(".").pop().toLowerCase().replace("jpg", "jpeg")}` : "image/jpeg";
  if (!f.ok) throw new Error(`file ${f.status}`);
  const buf = await f.arrayBuffer();
  if (buf.byteLength > 1e7) throw new Error("file too big");
  const key = `dtfile:${String(id).replace(/[^\w-]/g, "").slice(0, 80)}`;
  await env.RL.put(key, buf, { expirationTtl: 864e2, metadata: { type } });
  return `kv:${key}`;
}
const DT_DOC = /https:\/\/alidocs\.dingtalk\.com\/i\/nodes\/[\w-]+/;
async function dingtalkDoc(env, b, url) {
  const id = url.split("/").pop();
  let union = String(b.senderUnionId || "");
  if (!union && b.senderStaffId) {
    const r = await fetch(`https://oapi.dingtalk.com/topapi/v2/user/get?access_token=${await dingtalkToken(env)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userid: b.senderStaffId }) });
    const d = await r.json().catch(() => ({}));
    union = String(d.result?.unionid || d.result?.union_id || "");
    if (!union) throw new Error(`user/get ${d.errcode} ${String(d.errmsg || "").slice(0, 100)}`);
  }
  const h = { "x-acs-dingtalk-access-token": await dingtalkToken(env) }, op = `operatorId=${encodeURIComponent(union)}`;
  const [nr, br] = await Promise.all([fetch(`https://api.dingtalk.com/v2.0/wiki/nodes/${id}?${op}`, { headers: h }), fetch(`https://api.dingtalk.com/v1.0/doc/suites/documents/${id}/blocks?${op}`, { headers: h })]);
  const node = (await nr.json().catch(() => ({}))).node || {}, bd = await br.json().catch(() => ({}));
  if (!br.ok) throw new Error(`blocks ${br.status} ${bd.code || ""} ${String(bd.message || "").slice(0, 120)}${nr.ok ? "" : ` (node ${nr.status})`}`);
  const line = (x) => {
    const v = x[x.blockType] || {}, t = String(v.text || "").trim();
    return !t ? "" : x.blockType === "heading" ? `${"#".repeat(+String(v.level || "").replace(/\D/g, "") || 2)} ${t}` : /List$/.test(x.blockType) ? `- ${t}` : x.blockType === "blockquote" ? `> ${t}` : t;
  };
  return { title: String(node.name || "").slice(0, 80), body: (bd.result?.data || []).map(line).filter(Boolean).join("\n").slice(0, 8e3) };
}
// what reading shared docs did, without their words (last 20, two days), to see it work
async function dingtalkNote(env, line) {
  const log = await env.RL.get("dingtalk:doclog", "json").catch(() => null) || [];
  log.unshift(`${new Date().toISOString()} ${line}`.slice(0, 300));
  await env.RL.put("dingtalk:doclog", JSON.stringify(log.slice(0, 20)), { expirationTtl: 2 * 864e2 }).catch(() => {});
}
async function dingtalkKeep(env, b) {
  const { senderId, senderStaffId, senderNick, senderCorpId, senderUnionId, chatbotUserId, chatbotCorpId, conversationId, openThreadId, sessionWebhook, robotCode, ...rest } = b;
  const one = JSON.stringify({ at: new Date().toISOString(), ...rest });
  const log = await env.RL.get("dingtalk:other", "json").catch(() => null) || [];
  log.unshift(one.length > 4e3 ? { at: new Date().toISOString(), cut: one.slice(0, 4e3) } : JSON.parse(one));
  await env.RL.put("dingtalk:other", JSON.stringify(log.slice(0, 20)), { expirationTtl: 2 * 864e2 });
}
// the language to greet a member in before they have said anything (11-30, the user: "按用户系统语言软件语言推"): DingTalk
// gives a robot no app or system language (Feishu's LarkLocale has no counterpart), so the country code of their number
// (topapi/v2/user/get state_code) stands in, as on the other channels: 86, 852, 853, 886 Chinese, any other English; null
// when it cannot be read (both languages then). Their own words decide from their first message on.
export async function dingtalkUserZh(env, uid) {
  try {
    const r = await fetch(`https://oapi.dingtalk.com/topapi/v2/user/get?access_token=${encodeURIComponent(await dingtalkToken(env))}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userid: uid, language: "en_US" }), signal: AbortSignal.timeout(4000) });
    const d = await r.json().catch(() => ({}));
    const code = String(d.result?.state_code || "").replace(/\D/g, "");
    if (!code) { projectLog.log("dingtalk user lang", 0, JSON.stringify({ errcode: d.errcode ?? null })); return null; }
    return ["86", "852", "853", "886"].includes(code);
  } catch (e) { projectLog.error("dingtalk user lang", 0, e); return null; }
}
// someone just joined the organisation (11-02): the bot writes first, the opening line and the welcome card, once. An app
// whose chats live in the test environment does not greet from production (its people are met there, on their first message).
// One robot greets: DINGTALK_GREETER names its app ("" the default one; 11-30, the user: AIE Shanghai's robot "不greeting了
// 就由a network这个新的去做", so "instagent"); its event with no welcome of its own greets with the network's introduction
export async function dingtalkGreet(env, uid, corp, { entryWelcome, welcomeHead, welcomeCard }, key = "") {
  const app = dingtalkApp(env, key);
  if (!app?.id || env.STAGING && app.key && app.env === "staging") return;
  if (app.key !== String(env.DINGTALK_GREETER ?? "").toLowerCase()) return;
  const im = { kind: "dingtalk", p2p: true, staff: uid, chat: `u:${uid}`, ...app.key ? { app: app.key } : {}, bindingContext: { provider: "dingtalk", scope: `${app.id}:${corp}`, subject: uid } };
  return withDingtalkApp(app.key, () => entryWelcome(env, "dingtalk", uid, im, async (W) => {
    if (W?.intro) { const zh = await dingtalkUserZh(env, uid); return dingtalkApi(env, im, "sampleText", { content: zh === true ? W.intro.zh : zh === false ? W.intro.en : `${W.intro.zh}\n\n${W.intro.en}` }); }
    await dingtalkApi(env, im, "sampleText", { content: welcomeHead(W) });
    await dingtalkMsg(env, im, "actionCard", welcomeCard(true, W));
  }, { intro: true }));
}
