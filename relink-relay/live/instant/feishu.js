import { observeDelivery, createLogger } from "../observability.js";
import { fetchPublic } from "../public-fetch.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/feishu.js");
// Feishu API calls, delivery formats and attachment cache used by both the callback and the contact thread.
import { handlesLoad, showDeep, imHide } from "../handles.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { reactPick, reactPut } from "./react-pick.js";

const feishuBase = (env) => env.FEISHU_BASE || "https://open.feishu.cn";
// More than one Feishu app (11-30: instagent's own app "a network" beside AIE Shanghai's): the default app is FEISHU_APP_ID /
// _SECRET / _VERIFY_TOKEN / _ENCRYPT_KEY as before (key ""); each other app has a key listed in FEISHU_APPS ("instagent") and
// its own FEISHU_APP_ID_<KEY>, FEISHU_APP_SECRET_<KEY>, FEISHU_VERIFY_TOKEN_<KEY>, FEISHU_ENCRYPT_KEY_<KEY> (optional
// FEISHU_APP_NAME_<KEY>). Its events come to /feishu/<key> (its body is encrypted with its own key, so the app is known
// before it is read); its chats carry im.app = key (contact feishu:<key>:<open_id>, kept in t:me), and everything sent
// to them goes with that app's token. Calls made without an im (an image upload, a card update) use the app of the turn
// or event they run in (withFeishuApp), else the default app.
const FS_APP = new AsyncLocalStorage();
const envKey = (key) => String(key || "").toUpperCase().replace(/[^A-Z0-9]/g, "_");
export function feishuAppKeys(env) {
  return String(env.FEISHU_APPS || "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9_-]{1,32}$/.test(x));
}
export function feishuApp(env, key = "") {
  key = String(key || "").toLowerCase();
  if (!key) return { key: "", id: env.FEISHU_APP_ID, secret: env.FEISHU_APP_SECRET, verify: env.FEISHU_VERIFY_TOKEN, encrypt: env.FEISHU_ENCRYPT_KEY, name: env.FEISHU_APP_NAME };
  if (!feishuAppKeys(env).includes(key)) return null;
  const K = envKey(key);
  return { key, id: env[`FEISHU_APP_ID_${K}`], secret: env[`FEISHU_APP_SECRET_${K}`], verify: env[`FEISHU_VERIFY_TOKEN_${K}`], encrypt: env[`FEISHU_ENCRYPT_KEY_${K}`], name: env[`FEISHU_APP_NAME_${K}`], env: env[`FEISHU_APP_ENV_${K}`] || "" };
}
// the app a call runs for: the chat's own (im.app), else the turn's or event's, else the default one
export const feishuAppOf = (im) => String(im?.app ?? FS_APP.getStore() ?? "");
export const withFeishuApp = (key, fn) => FS_APP.run(String(key || ""), fn);
// a chat of the app this event came for: im.app (another app only) and, for someone in a private chat (who), the
// binding scope of that app (its own id, the tenant)
export function feishuBind(env, im, h, who) {
  const key = FS_APP.getStore() || "", app = feishuApp(env, key);
  if (key) im.app = key;
  if (who && app?.id && app.verify) im.bindingContext = { provider: "feishu", scope: `${app.id}:${h?.tenant_key || ""}`, subject: who };
  return im;
}
const inApp = (im, fn) => im && "app" in im && String(im.app || "") !== String(FS_APP.getStore() ?? "") ? FS_APP.run(String(im.app || ""), fn) : fn();
async function feishuToken(env, key = "") {
  const app = feishuApp(env, key);
  if (!app || key && !(app.id && app.secret)) throw new Error(`feishu app ${key} not configured`);
  const ck = key ? `feishu:tat:${key}` : "feishu:tat";
  const c = await env.RL.get(ck);
  if (c) return c;
  const r = await fetch(`${feishuBase(env)}/open-apis/auth/v3/tenant_access_token/internal`, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ app_id: app.id, app_secret: app.secret }) });
  const j = await r.json().catch(() => ({}));
  if (!j.tenant_access_token) throw new Error(`feishu token ${j.code} ${j.msg || r.status}`);
  await env.RL.put(ck, j.tenant_access_token, { expirationTtl: Math.max(60, (j.expire || 7200) - 600) });
  return j.tenant_access_token;
}

export async function feishuApi(env, path, init = {}, key = FS_APP.getStore() ?? "") {
  const r = await fetch(`${feishuBase(env)}/open-apis${path}`, { ...init, headers: { Authorization: `Bearer ${await feishuToken(env, key)}`, ...init.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code) {
    if (j.code === 99991663 || j.code === 99991661) await env.RL.delete(key ? `feishu:tat:${key}` : "feishu:tat");
    throw new Error(`feishu ${path.split("?")[0]} ${r.status} ${j.code} ${j.msg || ""}`);
  }
  return j.data || {};
}
export async function feishuMsg(env, im, type, content) {
  return observeDelivery("feishu", async () => {
  await handlesLoad(env);
  return feishuApi(env, "/im/v1/messages?receive_id_type=chat_id", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      receive_id: im.chat,
      msg_type: type,
      content: JSON.stringify(imHide(showDeep(content))),
    }),
  }, feishuAppOf(im));

  }, false);
}
// and.bot's own pages in a Feishu message (11-03, the user: review and the site should look better in Feishu): a link
// to aie.and.bot leaves the text and becomes a button under it, in a card; anything else stays plain text. lab.and.bot
// is not offered to people for now (11-04, the user: "lab.and.bot 这个不支持mcp接入了暂时，这个网址不对外"), so its links stay text.
// Link preview (url.preview.get) reaches only people in the app's availability scope, so attendees outside the
// organisation get this instead.
const ANDBOT_LINK = /https:\/\/aie\.and\.bot(?:\/[^\s<>"'，。；）)]*)?/g;
function andbotLinkLabel(url, zh) {
  const p = new URL(url).pathname;
  if (p.startsWith("/review") || p.startsWith("/join/review")) return zh ? "两分钟确认一下" : "Two minutes to check";
  if (p.startsWith("/bind")) return zh ? "连接你的账号" : "Connect your account";
  if (p.startsWith("/posters")) return zh ? "看海报" : "See the poster";
  if (p.startsWith("/program")) return zh ? "看议程" : "See the programme";
  return zh ? "打开 " + new URL(url).host : "Open " + new URL(url).host;
}
export async function feishuText(env, im, text) {
  return inApp(im, () => feishuTextIn(env, im, text));
}
async function feishuTextIn(env, im, text) {
  text = String(text || "");
  const links = [...new Set(text.match(ANDBOT_LINK) || [])].slice(0, 3);
  if (!links.length) return feishuMsg(env, im, "text", { text: text.slice(0, 15e3) });
  const zh = /[㐀-鿿]/.test(text);
  const body = links.reduce((t, u) => t.split(u).join(""), text).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[：:][ \t]*(?=\n\n|$)/g, (m) => m[0] === "：" ? "。" : ".").trim();
  const card = { config: { wide_screen_mode: true, enable_forward: true }, elements: [
    ...body ? [{ tag: "div", text: { tag: "plain_text", content: body.slice(0, 5e3) } }] : [],
    { tag: "action", actions: links.map((u, k) => ({ tag: "button", type: k ? "default" : "primary", text: { tag: "plain_text", content: andbotLinkLabel(u, zh) }, url: u })) }] };
  try { return await feishuMsg(env, im, "interactive", card); } catch (e) {
    projectLog.error("feishu link card", 65, e);
    return feishuMsg(env, im, "text", { text: text.slice(0, 15e3) });
  }
}

// an image in KV (a rendered card or a person's photo) uploaded once to Feishu; its image_key kept a day (needs im:resource)
export async function feishuImage(env, kvKey) {
  const app = FS_APP.getStore() || "", ck = app ? `feishu:img:${app}:${kvKey}` : `feishu:img:${kvKey}`, c = await env.RL.get(ck);
  if (c) return c;
  const buf = await env.RL.get(kvKey, "arrayBuffer");
  if (!buf) throw new Error(`no image ${kvKey}`);
  const key = await feishuUpload(env, buf, "image/jpeg");
  await env.RL.put(ck, key, { expirationTtl: 86400 });
  return key;
}
async function feishuUpload(env, buf, type) {
  const fd = new FormData();
  fd.append("image_type", "message");
  fd.append("image", new Blob([buf], { type }), type === "image/png" ? "image.png" : type === "image/gif" ? "image.gif" : "image.jpg");
  const d = await feishuApi(env, "/im/v1/images", { method: "POST", body: fd });
  if (!d.image_key) throw new Error("feishu image: no key");
  return d.image_key;
}
// an image on the web (a bio page's avatar or cover), fetched and uploaded once a day
export async function feishuImageUrl(env, url, userAgent) {
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(url)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const app = FS_APP.getStore() || "", ck = app ? `feishu:imgu:${app}:${h}` : `feishu:imgu:${h}`, c = await env.RL.get(ck);
  if (c) return c;
  const { response: r } = await fetchPublic(url, { env, headers: { "user-agent": userAgent }, signal: AbortSignal.timeout(8e3) });
  const type = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new Error(`image ${r.status} ${type}`);
  const buf = await r.arrayBuffer();
  if (buf.byteLength > 5e6) throw new Error("image too big");
  const key = await feishuUpload(env, buf, type);
  await env.RL.put(ck, key, { expirationTtl: 86400 });
  return key;
}
// rendered cards (…/d/<deck>/<deck>-c<i>.jpg, as peopleCards hands them over) to a Feishu chat, one image each; how many
// went out (0: none, and the caller sends the text instead)
export async function feishuMedia(env, im, media, onSent = null) {
  return inApp(im, () => feishuMediaIn(env, im, media, onSent));
}
async function feishuMediaIn(env, im, media, onSent) {
  let n = 0;
  for (const u of media || []) {
    const m = String(u).match(/\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?(c\d+)\.jpg$/);
    if (!m) continue;
    const k = await feishuImage(env, `deckimg:${m[1]}:${m[2]}:jpg`).catch((e) => (projectLog.error("feishu card img", 109, e), null));
    if (k && await feishuMsg(env, im, "image", { image_key: k }).then((r) => (onSent?.(r, [u]), true), (e) => (projectLog.error("feishu card send", 110, e), false))) n++;
  }
  return n;
}

// A reaction on the person's message the moment it arrives, chosen by what it means (react-pick.js, 11-30): a working one
// comes off when the answer is done (kept by message id too, as the turn may have been queued before it landed)
export async function feishuReact(env, im, text) {
  if (!im.msg) return;
  const { fs: emoji, working } = await reactPick(env, text, im.msg);
  const d = await feishuApi(env, `/im/v1/messages/${im.msg}/reactions`, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ reaction_type: { emoji_type: emoji } }) }, feishuAppOf(im)).catch((e) => (projectLog.error("feishu react", 142, emoji, e), null));
  if (!d?.reaction_id || !working) return;
  im.reactId = d.reaction_id;
  await reactPut(env, "feishu", im.msg, d.reaction_id, (rid) => feishuApi(env, `/im/v1/messages/${im.msg}/reactions/${rid}`, { method: "DELETE" }, feishuAppOf(im)).catch(() => null));
}
