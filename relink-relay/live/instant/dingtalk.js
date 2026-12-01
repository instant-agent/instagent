import { observeDelivery, createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/dingtalk.js");
// DingTalk wire formats, destination selection and delivery. Account ownership and
// conversation queues are resolved by the caller before these operations run.
import { handlesLoad, showDeep, imHide } from "../handles.js";
import { CARD_OPT, cardOptLabel, KNOCK_LABELS } from "./card-options.js";
import { readPart, deckKey } from "./parts.js";
import { reactPick, reactPut } from "./react-pick.js";
import { AsyncLocalStorage } from "node:async_hooks";

// More than one DingTalk app (11-30: instagent's own "a network" robot beside AIE Shanghai's, in the same organisation): the
// default app is DINGTALK_APP_KEY / _SECRET as before (key ""); each other app has a key listed in DINGTALK_APPS
// ("instagent") and its own DINGTALK_APP_KEY_<KEY> (Client ID, also its robotCode) and DINGTALK_APP_SECRET_<KEY>, with
// DINGTALK_APP_ENV_<KEY> = "staging" when its chats all live in the test environment. Its robot messages come over its own
// Stream connection (index.js, object "_dingtalk_link:<key>"); its chats carry im.app = key (contact dingtalk:<key>:<staff>,
// where-to-send dingtalk:to:<key>:<chat>, kept in t:me), and everything sent to them goes with that app's token and robotCode.
// Calls made without an im (a file download, a doc read) use the app of the turn or frame they run in (withDingtalkApp).
const DT_APP = new AsyncLocalStorage();
const envKey = (key) => String(key || "").toUpperCase().replace(/[^A-Z0-9]/g, "_");
export function dingtalkAppKeys(env) {
  return String(env.DINGTALK_APPS || "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9_-]{1,32}$/.test(x));
}
export function dingtalkApp(env, key = "") {
  key = String(key || "").toLowerCase();
  if (!key) return { key: "", id: env.DINGTALK_APP_KEY, secret: env.DINGTALK_APP_SECRET, env: "" };
  if (!dingtalkAppKeys(env).includes(key)) return null;
  const K = envKey(key);
  return { key, id: env[`DINGTALK_APP_KEY_${K}`], secret: env[`DINGTALK_APP_SECRET_${K}`], env: env[`DINGTALK_APP_ENV_${K}`] || "" };
}
export const dingtalkAppOf = (im) => String(im?.app ?? DT_APP.getStore() ?? "");
export const withDingtalkApp = (key, fn) => DT_APP.run(String(key || ""), fn);
// where a chat's messages go when not in answer to one (p2p, staff, app): one record per app, as two robots can share a group
export const dtToKey = (chat, app = "") => app ? `dingtalk:to:${app}:${chat}` : `dingtalk:to:${chat}`;
const robotOf = (env, im) => dingtalkApp(env, dingtalkAppOf(im))?.id;

export const dtGo = (t) => `dtmd://dingtalkclient/sendMessage?content=${encodeURIComponent(t)}`;

export function dingtalkWelcomeCard(zh, w, programAsk, webUrl) {
  // an event's own welcome names its menu (w.title); the built-in one is AIE Shanghai's
  return { title: w?.title || (zh ? "AIE Shanghai 菜单" : "AIE Shanghai menu"), btnOrientation: "0",
    text: [...w.items.map(([, t, d]) => `**${t}**  \n${d}`), `**${w.meetTitle}**  \n${w.meet}`, w.tail].join("\n\n"),
    btns: [...w.items.map(([k, t]) => ({ title: t, actionURL: dtGo(k === "program" ? programAsk : t) })), { title: `${w.meetTitle} · ${w.start}`, actionURL: dtGo(w.start) }, { title: `🌐 ${w.web}`, actionURL: webUrl }] };
}

// DingTalk: one action card per suggestion, its pictures in the markdown and its answers as buttons. A button sends its
// words back as their message (dtmd://); the words name the card, and the thread keeps them as that card's answer
export function dingtalkCardOpts(c, urls, zh) {
  const said = (act) => `${cardOptLabel(act, zh)}${zh ? "：" : ": "}${c.title}`.slice(0, 120);
  return { title: String(c.title || "").slice(0, 30) || "a network", text: [...urls.map((u) => `![](${u})`), String(c.head || "").replace(/([^\n])\n(?!\n)/g, "$1  \n")].join("\n\n").slice(0, 5e3),
    btns: CARD_OPT.map(([, act]) => ({ title: cardOptLabel(act, zh), actionURL: dtGo(said(act)) })), taps: Object.fromEntries(CARD_OPT.map(([, act]) => [said(act), { match: c.id, act }])) };
}
// DingTalk: a request card as one action card, its four answers as buttons (11-05). The words each button sends name the
// one who asked, and the thread keeps them as that request's answer (dt:taps { knock: pair, n }), matched exactly; when
// another request already has the same words, its short tag tells them apart
export function dingtalkKnockOpts(head, pair, zh, taps = {}) {
  const first = String(head || "").split("\n")[0].trim(), a = first.indexOf("："), b = first.indexOf(": ");
  const who0 = (a >= 0 ? first.slice(a + 1) : b >= 0 ? first.slice(b + 2) : first).trim().slice(0, 24) || String(pair).slice(-4);
  const words = (who) => KNOCK_LABELS(zh).map((l, i) => `${i + 1} ${l}${zh ? "：" : ": "}${who}`.slice(0, 120));
  let ws = words(who0);
  if (ws.some((w) => taps[w] && taps[w].knock !== pair)) ws = words(`${who0} · ${String(pair).slice(-4)}`);
  return { title: (zh ? "有人想认识你" : "Someone would like to meet you"), text: String(head || "").replace(/([^\n])\n(?!\n)/g, "$1  \n").slice(0, 5e3),
    btns: KNOCK_LABELS(zh).map((l, i) => ({ title: l, actionURL: dtGo(ws[i]) })), taps: Object.fromEntries(ws.map((w, i) => [w, { knock: pair, n: i + 1 }])) };
}
// a thread's DingTalk button words, the newest kept (each card adds its own; 60 is a dozen or more cards back)
export async function dtTapsPut(st, add) {
  const taps = await st.get("dt:taps") || {}, now = Date.now();
  await st.put("dt:taps", Object.fromEntries([...Object.entries(taps).filter(([k]) => !(k in add)), ...Object.entries(add).map(([k, v]) => [k, { ...v, at: now }])].slice(-60)));
}

export async function dingtalkSign(secret, ts) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}\n${secret}`)));
  return btoa(String.fromCharCode(...mac));
}

export async function dingtalkToken(env, key = DT_APP.getStore() ?? "") {
  const app = dingtalkApp(env, key);
  if (!app) throw new Error(`dingtalk app ${key} not listed`);
  const ck = app.key ? `dingtalk:token:${app.key}` : "dingtalk:token";
  const hit = await env.RL.get(ck);
  if (hit) return hit;
  if (!app.id || !app.secret) throw new Error(`dingtalk app ${key} not configured`);
  const r = await fetch("https://api.dingtalk.com/v1.0/oauth2/accessToken", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appKey: app.id, appSecret: app.secret }) });
  const d = await r.json().catch(() => ({}));
  if (!d.accessToken) throw new Error(`dingtalk token ${r.status} ${d.code || ""}`);
  await env.RL.put(ck, d.accessToken, { expirationTtl: Math.max(60, (Number(d.expireIn) || 7200) - 300) });
  return d.accessToken;
}
// one message (text / markdown / actionCard) back to where it came from
// A reaction on the person's message as it arrives, chosen by what it means (react-pick.js, 11-30, the user: "dingding也有吧"):
// the robot's emotion reply, a small bubble under their message (emotionType 2, the text emotion with the emoji as its text);
// a working one is recalled when the turn ends (dingtalkUnreact)
const dtEmotion = (im, e) => ({ openMsgId: im.msg, openConversationId: im.chat, emotionType: 2, emotionName: e,
  textEmotion: { emotionId: "2659900", emotionName: e, text: e, backgroundId: "im_bg_1" } });
async function dtEmotionCall(env, im, e, recall) {
  const r = await fetch(`https://api.dingtalk.com/v1.0/robot/emotion/${recall ? "recall" : "reply"}`, { method: "POST", signal: AbortSignal.timeout(4000),
    headers: { "content-type": "application/json", "x-acs-dingtalk-access-token": await dingtalkToken(env, dingtalkAppOf(im)) }, body: JSON.stringify({ ...dtEmotion(im, e), robotCode: robotOf(env, im) }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d?.success === false) { projectLog.error("dingtalk emotion", 160, recall ? "recall" : "reply", r.status, JSON.stringify(d).slice(0, 200)); return false; }
  return true;
}
export async function dingtalkReact(env, im, text) {
  if (!im.msg || !im.chat || !robotOf(env, im)) return;
  const p = await reactPick(env, text, im.msg);
  if (await dtEmotionCall(env, im, p.e, false) && p.working) await reactPut(env, "dingtalk", im.msg, p.e, (e) => dtEmotionCall(env, im, e, true));
}
export const dingtalkUnreact = (env, im, e) => dtEmotionCall(env, im, e, true);
export async function dingtalkMsg(env, im, type, body) {
  return observeDelivery("dingtalk", async () => {
  await handlesLoad(env);
  body = imHide(showDeep(body));
  if (im.hook && im.hookUntil > Date.now() + 6e4) {
    const r = await fetch(im.hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ msgtype: type, [type]: body }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && !d.errcode) return;
    projectLog.error("dingtalk hook", 65, r.status, d.errcode, String(d.errmsg || "").slice(0, 120));
  }
  // past the webhook: the robot API, where an action card goes as its markdown with the buttons' words under it
  if (type === "actionCard" && body.btns?.length >= 2 && body.btns.length <= 5) {
    const p = { title: body.title, text: body.text };
    body.btns.forEach((b, i) => { p[`actionTitle${i + 1}`] = b.title; p[`actionURL${i + 1}`] = b.actionURL; });
    return dingtalkApi(env, im, `sampleActionCard${body.btns.length}`, p);
  }
  const [msgKey, msgParam] = type === "text" ? ["sampleText", { content: body.content }]
    : type === "markdown" ? ["sampleMarkdown", body] : ["sampleMarkdown", { title: body.title, text: `${body.text}\n\n${(body.btns || []).map((x) => x.title).join(" / ")}` }];
  return dingtalkApi(env, im, msgKey, msgParam);

  }, false);
}
export async function dingtalkApi(env, im, msgKey, msgParam) {
  await handlesLoad(env);
  msgParam = imHide(showDeep(msgParam));
  const path = im.p2p ? "/v1.0/robot/oToMessages/batchSend" : "/v1.0/robot/groupMessages/send";
  const r = await fetch(`https://api.dingtalk.com${path}`, { method: "POST", headers: { "content-type": "application/json", "x-acs-dingtalk-access-token": await dingtalkToken(env, dingtalkAppOf(im)) },
    body: JSON.stringify({ robotCode: robotOf(env, im), msgKey, msgParam: JSON.stringify(msgParam), ...im.p2p ? { userIds: [im.staff] } : { openConversationId: im.chat } }) });
  if (!r.ok) throw new Error(`dingtalk send ${r.status} ${(await r.text()).slice(0, 160)}`);
}

// a message later, not in answer to one (a binding code, a connection note): by the robot API to where that chat is
export async function dingtalkPush(env, chat, text, verifiedTarget, app = "") {
  const to = verifiedTarget ?? await env.RL.get(dtToKey(chat, app), "json");
  if (!to) throw new Error("dingtalk: unknown chat");
  return dingtalkApi(env, { kind: "dingtalk", chat, ...app ? { app } : {}, ...to }, "sampleText", { content: String(text).slice(0, 5e3) });
}
// an image (a KV key like photo:<handle> / deckimg:..., or a web address) uploaded as DingTalk media once a day, then sent
async function dingtalkMedia(env, src, app = "") {
  const ck = app ? `dingtalk:media:${app}:${src}` : `dingtalk:media:${src}`, c = await env.RL.get(ck);
  if (c) return c;
  let buf, type = "image/jpeg";
  if (/^https:\/\//.test(src)) {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`image ${r.status}`);
    type = (r.headers.get("content-type") || type).split(";")[0];
    buf = await r.arrayBuffer();
  } else buf = await env.RL.get(src, "arrayBuffer");
  if (!buf) throw new Error(`no image ${src}`);
  const fd = new FormData();
  fd.append("media", new Blob([buf], { type }), type === "image/png" ? "image.png" : type === "image/gif" ? "image.gif" : "image.jpg");
  const r = await fetch(`https://oapi.dingtalk.com/media/upload?access_token=${encodeURIComponent(await dingtalkToken(env, app))}&type=image`, { method: "POST", body: fd });
  const d = await r.json().catch(() => ({}));
  if (!d.media_id) throw new Error(`dingtalk media ${d.errcode || r.status} ${String(d.errmsg || "").slice(0, 80)}`);
  await env.RL.put(ck, d.media_id, { expirationTtl: 86400 });
  return d.media_id;
}
export async function dingtalkImage(env, im, src) {
  return dingtalkApi(env, im, "sampleImageMsg", { photoURL: await dingtalkMedia(env, src, dingtalkAppOf(im)) });
}

export function dingtalkText(env, im, value) {
  const content = String(value || "").trim().slice(0, 5000);
  if (content) return dingtalkMsg(env, im, "text", { content });
}

function imagePart(text, format) {
  const p = readPart(text, format.programImage);
  if (p.kind === "programme") return { url: format.programUrl(p.match), caption: p.caption };
  if (p.kind === "photo") return { token: p.token, caption: p.caption };
  if (p.kind === "deck") return { key: deckKey(p.deck, p.card), caption: p.caption };
  return null;
}

async function photoKey(env, token) {
  const handle = await env.RL.get(`photo:tok:${token}`);
  return handle && `photo:${handle}`;
}

// one part of an answer: a programme picture as an image with its link, anything else as text
export async function dingtalkPart(env, im, value, format) {
  const text = String(value || "").trim();
  const image = imagePart(text, format);
  if (image) {
    const src = image.token ? await photoKey(env, image.token) : image.url || image.key;
    if (src) await dingtalkImage(env, im, src).catch((e) => projectLog.error("dingtalk img", 144, e));
    if (image.caption) await dingtalkText(env, im, image.caption);
    return;
  }
  return dingtalkText(env, im, format.turnText([text], ""));
}
// one answer as one message (11-03, the user: "整个进入后的welcome boarding是乱的"): its paragraphs and a programme
// picture together in one markdown message, as the web page shows them; when the first words are alone for 1.5 s they go
// out at once so nobody waits on a slow answer. A person's photo or a deck page (no public address) follows as an image.
export function dingtalkOutbox(env, im, format) {
  const md = [], pics = [];
  let early = null, sent = false, sending = null;
  const out = () => {
    const text = md.splice(0).join("\n\n").replace(/([^\n])\n(?!\n)/g, "$1  \n");
    if (!text) return null;
    const head = text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/[#*>\[\]()`]/g, "").trim().split("\n")[0].slice(0, 30) || "a network";
    return dingtalkMsg(env, im, "markdown", { title: head, text: text.slice(0, 5e3) });
  };
  return {
    menu: () => {},
    part: async (value) => {
      const text = String(value || "").trim();
      const image = imagePart(text, format);
      if (image) {
        const caption = image.caption.trim();
        if (image.url) {
          md.push(`![](${image.url})`);
          if (caption) md.push(caption.replace(/(https:\/\/\S+)/, "[$1]($1)"));
        } else {
          const src = image.token ? await photoKey(env, image.token) : image.key;
          if (src) pics.push(src);
          if (caption) md.push(caption);
        }
        return;
      }
      const paragraph = format.turnText([text], "");
      if (!paragraph) return;
      md.push(paragraph);
      if (!sent && !early) {
        early = setTimeout(() => {
          early = null;
          if (md.length === 1 && !pics.length) {
            sent = true;
            sending = out()?.catch((e) => projectLog.error("dingtalk early", 187, e));
          }
        }, 1500);
      }
    },
    flush: async () => {
      if (early) { clearTimeout(early); early = null; }
      if (sending) await sending;
      sent = true;
      await out()?.catch((e) => projectLog.error("dingtalk answer", 196, e));
      for (const src of pics.splice(0)) await dingtalkImage(env, im, src).catch((e) => projectLog.error("dingtalk img", 197, e));
    }
  };
}
