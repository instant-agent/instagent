// Hidden figures (11-30, the user through card: "我们可以直接增加一种 hidden figure 吧，他的身份可以在没有相互加之前是隐的。
// 现在我们只是暂时把这个模式用在了所有人身上，回头把所有人的状态打开就好了").
// A person's identity is "hidden" or "open": their own profile field `identity`, else their node's (node-config.js
// `identity`, the node's KV record over it, so opening everyone is one switch). A viewer sees a hidden person in full only
// once the two are connected (their cev log, what Mutual shows). Until then the person leaves the relay as a figure: a role,
// a generalized institution, why the two would meet, two topics and a city, plus an opaque `ref` that only this viewer's
// requests can turn back into the person. No name, handle, avatar, affiliation or page link, to the page or to the model.
import { mutualOf } from "./mutual-state.js";
import { nodeState, eventsOf } from "./scope.js";
import { NODE_PLUGINS } from "../node-config.js";

const low = (x) => String(x || "").trim().toLowerCase();
export const hfOn = (env) => env?.HIDDEN_FIGURES === "on";

// the person's own state over their node's; anything but "hidden" is open
export function identityOf(bot, conf) {
  const own = bot?.identity === "hidden" || bot?.identity === "open" ? bot.identity : null;
  return own || (conf?.identity === "hidden" ? "hidden" : "open");
}

// may this viewer see this person in full: open, themselves, or connected (st: mutualOf(viewer) map, read once per list)
export function seesFull(viewerHandle, personHandle, identity, st) {
  if (identity !== "hidden") return true;
  if (viewerHandle && low(viewerHandle) === low(personHandle)) return true;
  return st?.get(low(personHandle)) === "connected";
}

// one read per list: the viewer's pair states (cev only, never their own log here)
export const viewerStates = (env, viewerHandle) => viewerHandle ? mutualOf(env, viewerHandle, { ms: 800 }) : Promise.resolve(new Map());

// institutions with this few people in the pool are named generically while hidden (11-30, the user via card: "机构的这个可以也引入")
export function instKind(inst) {
  const s = low(inst);
  if (/universit|college|école|ecole|school|universidad|università|universität|\bucl\b|\beth\b|\bepfl\b|\bmit\b|kaist|polytechn|institute of technology|\btu\b|technische|大学/.test(s)) return { en: "a university", zh: "一所大学" };
  if (/national|institutes? of health|\bnih\b|laborator|research (center|centre|institute)|institut|max planck|inria|cnrs|csiro|riken|academy|研究院|研究所/.test(s)) return { en: "a research institute", zh: "一家研究机构" };
  return s ? { en: "a company", zh: "一家公司" } : { en: "", zh: "" };
}
export function instShown(inst, poolCount) {
  if (!inst) return { en: "", zh: "" };
  return poolCount != null && poolCount <= 2 ? instKind(inst) : { en: String(inst), zh: String(inst) };
}

// ---- opaque refs: AES-GCM over the handle, bound to the viewer (AAD), so a ref is useless in anyone else's requests
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
const keys = new Map();
async function key(env) {
  const raw = env?.HF_KEY || env?.OPS_KEY || env?.ADMIN_KEY || "";
  if (!raw) throw new Error("hidden figures need HF_KEY");
  if (!keys.has(raw)) keys.set(raw, crypto.subtle.digest("SHA-256", enc.encode("hf|" + raw)).then((d) => crypto.subtle.importKey("raw", d, "AES-GCM", false, ["encrypt", "decrypt"])));
  return keys.get(raw);
}
export async function refFor(env, viewerHandle, personHandle) {
  // the same person gives this viewer the same ref every time (lists can dedupe and remember it): the IV is derived from
  // the secret, the viewer and the person, so it never repeats across different pairs
  const iv = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`iv|${env?.HF_KEY || env?.OPS_KEY || env?.ADMIN_KEY}|${low(viewerHandle)}|${low(personHandle)}`))).slice(0, 12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(low(viewerHandle)) }, await key(env), enc.encode(low(personHandle))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return "hf." + b64u(out);
}
export const isRef = (x) => typeof x === "string" && /^hf\.[\w-]{20,}$/.test(x);
// the person behind a ref, for this viewer only; null when it is not theirs or not a ref
export async function refOpen(env, viewerHandle, ref) {
  if (!isRef(ref)) return null;
  try {
    const u = unb64u(ref.slice(3));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12), additionalData: enc.encode(low(viewerHandle)) }, await key(env), u.slice(12));
    return dec.decode(pt) || null;
  } catch { return null; }
}

// the figure a viewer gets for a hidden person. p: what the list had ({handle, aff|inst, role, why, tags, city, pool})
export async function figure(env, viewerHandle, p) {
  const role = p.role && typeof p.role === "object" ? p.role : { en: p.role_en || p.role || "", zh: p.role_zh || p.role || "" };
  const why = p.why && typeof p.why === "object" ? p.why : { en: p.why_en || p.why || "", zh: p.why_zh || p.why || "" };
  return {
    hidden: true, ref: await refFor(env, viewerHandle, p.handle),
    role, inst: instShown(p.aff || p.inst || p.institution || "", p.pool), why,
    tags: Array.isArray(p.tags) ? p.tags.slice(0, 2) : [], city: p.city || "",
    ...p.look ? { look: p.look } : {},
  };
}

// what the chat model may know of a hidden person: the same figure, labelled by its ref, never a name
export const figureLine = (f, zh = false) => `${f.ref}: ${zh ? f.role.zh || f.role.en : f.role.en || f.role.zh}${f.inst[zh ? "zh" : "en"] ? ` · ${f.inst[zh ? "zh" : "en"]}` : ""}${f.city ? ` · ${f.city}` : ""}${f.tags?.length ? ` · ${f.tags.map((t) => t[zh ? "zh" : "en"] || t.en).join(", ")}` : ""} (name hidden until you two are connected)`;

// is this person hidden: their own choice first (own: KV identity:own, {handle: "hidden" | "open"}; 11-30, the user: a person
// who turns hiding on stays hidden whatever the event's switch says), else the event's `identity` (its KV record over
// node-config.js), unless the event's record lists them in `open` (people the network opens early)
export function hiddenIn(ns, h, own = null) {
  if (!h) return false;
  const mine = own?.[low(h)];
  if (mine === "hidden") return true;
  if (mine === "open") return false;
  if (!ns) return false;
  for (const id of eventsOf(ns, h)) {
    const d = { ...NODE_PLUGINS[id] || {}, ...ns.desc?.[id] || {} };
    if (d.identity === "hidden" && !(Array.isArray(d.open) && d.open.map(low).includes(low(h)))) return true;
  }
  return false;
}

// how many people in the directory share each institution (for the small-institution rule); the light directory, a minute
let poolCache = { at: 0, m: null };
export async function instPool(env) {
  if (poolCache.m && Date.now() - poolCache.at < 6e4) return poolCache.m;
  const dir = await env.RL.get("dir", "json").catch(() => null) || [];
  const m = new Map();
  for (const e of dir) { const k = low(e?.affiliation); if (k) m.set(k, (m.get(k) || 0) + 1); }
  poolCache = { at: Date.now(), m };
  return m;
}

// a person's role without who they are: their stage and their field, from the directory row
export function roleOf(e) {
  let st = String(e?.current_role || e?.role || "").replace(/\s+at\s+.*$/i, "").replace(/[,(].*$/, "").trim().slice(0, 40) || "Researcher";
  // a role line that holds any word of their name, or of their institution, says who they are (11-30, interface: a test
  // account's role read "Test person A"): then only "Researcher"
  const words = (x) => String(x || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 || /[\u3400-\u9fff]/.test(w));
  const own = new Set([...words(e?.name), ...words(e?.affiliation || e?.aff || e?.institution)].filter((w) => !["university", "institute", "the", "and", "of"].includes(w)));
  if (words(st).some((w) => own.has(w))) st = "Researcher";
  // never their focus: for a bot built from the programme it is a paper title, which says who they are (11-30, the user's
  // iMessage: "Researcher · Self-Compacting Language Model Agents"). The field comes from the judged roles (hf:roles)
  return { en: st, zh: st };
}

// one viewer's lens over a list: hide(h) says whether h reaches them as a figure; fig(e, extra) makes it. Off (flag off or
// no viewer): nothing is hidden
const lensCache = new Map();
export function hfLens(env, viewer) {
  if (!hfOn(env) || !viewer) return Promise.resolve({ on: false, hide: () => false, fig: null, open: async () => null });
  // one list (Mutual's items, a turn's lines) asks many times in a row: the same lens for three seconds
  const k = low(viewer), c = lensCache.get(k);
  if (c && Date.now() - c.at < 3e3) return c.p;
  const p = lensMake(env, viewer);
  lensCache.set(k, { at: Date.now(), p });
  if (lensCache.size > 200) lensCache.delete(lensCache.keys().next().value);
  return p;
}
async function lensMake(env, viewer) {
  const [ns, st, pool, own] = await Promise.all([nodeState(env).catch(() => null), viewerStates(env, viewer), instPool(env), ownIdentity(env)]);
  const hide = (h) => !!h && low(h) !== low(viewer) && st.get(low(h)) !== "connected" && hiddenIn(ns, h, own);
  const roles = await judgedRoles(env);
  const fig = async (e, extra = {}) => figure(env, viewer, { look: await stealthLook(env, e.handle), handle: e.handle, aff: e.affiliation || e.aff || e.institution || "", pool: pool.get(low(e.affiliation || e.aff || e.institution)) ?? 0, role: extra.role || roles[low(e.handle)] || roleOf(e), why: extra.why || "", tags: extra.tags || [], city: e.city || "" });
  return { on: true, hide, fig, open: (ref) => refOpen(env, viewer, ref), states: st };
}

// ---- masking what is already written. Lines about a request, a pending knock or a held card are composed in many places
// with the person's name and @handle in them; for a viewer who may not see that person, each of those exact strings is
// swapped for the figure (their ref, their role). Only the strings known for that person are touched, whole: no guessing.
// entries: [{ h, ref, name, label }]
const escRe = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// refs: false for what a person reads (a chat app, the held cards, their box): the ref is for acting, never shown; the
// @handle goes and the name becomes the role
export function masker(entries, { refs = true } = {}) {
  const es = (entries || []).filter((e) => e?.h && e.ref);
  if (!es.length) return (x) => x;
  const subs = [];
  for (const e of es) {
    const to = refs ? e.ref : "";
    if (!refs) subs.push([new RegExp(`\\s*[（(]\\s*@${escRe(e.h)}(?![\\w-])\\s*[)）]`, "gi"), ""], [new RegExp(`\\s*[（(]\\s*@${escRe(e.h)}(?![\\w-])\\s*·\\s*`, "gi"), " ("]);
    subs.push([new RegExp(`@${escRe(e.h)}(?![\\w-])`, "gi"), to || e.label || "a researcher"]);
    if (e.name && String(e.name).trim().length >= 2) subs.push([new RegExp(`(?<![\\w])${escRe(String(e.name).trim())}(?![\\w])`, "g"), e.label || "a researcher"]);
    subs.push([new RegExp(`(?<![\\w@./-])${escRe(e.h)}(?![\\w-])`, "gi"), to || e.label || "a researcher"]);
    // an institution few share is said as "a university" / "a company" (instShown); lines cut it at a bracket, so both forms
    if (e.aff && e.inst && e.aff !== e.inst) for (const a of [...new Set([String(e.aff).trim(), String(e.aff).split(/\s*[(（]/)[0].trim()])].filter((x) => x.length >= 2).sort((x, y) => y.length - x.length)) subs.push([new RegExp(`(?<![\\w])${escRe(a)}(?![\\w])`, "g"), e.inst]);
  }
  const one = (s) => subs.reduce((t, [re, to]) => t.replace(re, to), s);
  const deep = (x) => typeof x === "string" ? one(x) : Array.isArray(x) ? x.map(deep) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deep(v)])) : x;
  return deep;
}

// the entries for the people in hs this viewer may not see (dirRow(h) -> directory or unlisted row)
export async function maskEntries(env, lens, hs, dirRow) {
  if (!lens?.on) return [];
  const out = [];
  for (const h of [...new Set((hs || []).filter(Boolean).map(low))]) {
    if (!lens.hide(h)) continue;
    const e = await dirRow(h).catch(() => null) || { handle: h };
    const f = await lens.fig({ ...e, handle: h });
    out.push({ h, ref: f.ref, name: e.name || "", label: f.role.en, aff: e.affiliation || e.aff || "", inst: f.inst.en });
  }
  return out;
}

// each person's own choice (KV identity:own): read once a minute at most, written by the person (POST /identity)
let ownCache = { at: 0, v: null };
export async function ownIdentity(env, fresh = false) {
  if (!fresh && ownCache.v && Date.now() - ownCache.at < 3e4) return ownCache.v;
  const v = await env.RL.get("identity:own", "json").catch(() => null) || {};
  ownCache = { at: Date.now(), v };
  return v;
}
// mode: "hidden" | "open" | null (null: follow the event again)
export async function setOwnIdentity(env, h, mode) {
  const v = { ...await ownIdentity(env, true) };
  if (mode === "hidden" || mode === "open") v[low(h)] = mode; else delete v[low(h)];
  await env.RL.put("identity:own", JSON.stringify(v));
  ownCache = { at: Date.now(), v };
  return v[low(h)] || null;
}

// their own scene as a hidden picture draws it (interface, 11-30): the look's shape only, never words, tags, asks, name,
// affiliation, line, domain, brand or avatar (card's Scenes.stealth keeps the same keys); 600 ms at most, else none
const LOOK_KEYS = ["template", "palette", "bg", "bg2", "tone", "props", "seed"];
export async function stealthLook(env, h) {
  if (!h || !env?.PERSON) return null;
  const p = await Promise.race([env.PERSON.get(env.PERSON.idFromName(low(h)), { locationHint: "enam" }).profile().catch(() => null), new Promise((r) => setTimeout(() => r(null), 600))]);
  const l = p?.look && typeof p.look === "object" ? p.look : null;
  if (!l) return null;
  const out = Object.fromEntries(LOOK_KEYS.filter((k) => l[k] != null).map((k) => [k, l[k]]));
  return Object.keys(out).length ? out : null;
}

// the look of someone the viewer may see (open, or connected): the whole scene with its words, name, affiliation and
// brand, never quotes, links or asks (card, 11-30: otherwise everyone stays wordless after opening)
export async function openLook(env, h) {
  if (!h || !env?.PERSON) return null;
  const p = await Promise.race([env.PERSON.get(env.PERSON.idFromName(low(h)), { locationHint: "enam" }).profile().catch(() => null), new Promise((r) => setTimeout(() => r(null), 600))]);
  const l = p?.look && typeof p.look === "object" ? p.look : null;
  if (!l) return null;
  return Object.fromEntries(Object.entries(l).filter(([k]) => !/quote|url|link|ask|src|source/i.test(k)));
}

// what each matched person does, as the matching judged it from their own material (KV hf:roles, {handle: {en, zh}}, written
// with the near lists): a stage and a field, never a name, an institution or a paper title
let rolesCache = { at: 0, v: null };
export async function judgedRoles(env) {
  if (rolesCache.v && Date.now() - rolesCache.at < 6e4) return rolesCache.v;
  const v = await env?.RL?.get("hf:roles", "json").catch(() => null) || {};
  rolesCache = { at: Date.now(), v };
  return v;
}
