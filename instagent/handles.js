// A bot's handle as people see it. The handle a bot was built with is its id, for good: its PERSON object, every KV key
// under it, the lists it is in and its owner binding stay on that id and nothing is ever copied. What people and agents
// see is a field: one KV key "handles" = {shown: {<id>: <name>}, byShown: {<name>: <id>}}.
//   shown    the name each renamed bot goes by now (a bot never renamed has no entry: it is shown as its id)
//   byShown  every name a bot has gone by, to its id: the one it goes by now and the ones before, which stay its own,
//            so an old link, card or @mention still reaches it and nobody else can take that name
// Every way a handle comes IN (an @mention in a message, <h>.<site domain>, /a/<h>, /a2a/<h>, a tool call, an admin path)
// goes through resolveHandle / resolveText to the id; every way one goes OUT to a person or an agent (messages on each
// app, the web chat, pages, cards, the agent card, what the model reads) goes through shownHandle / showText. With
// nobody renamed the map is empty and every one of these gives back exactly what it was given.
export const HANDLE = /^[a-z][a-z0-9-]{2,23}$/;
export const SIM_PREFIX = /^qa-sim-/;
const TTL = 30e3;
const EMPTY = Object.freeze({ shown: Object.freeze({}), byShown: Object.freeze({}) });
const cache = { domain: "site.invalid", map: EMPTY, at: 0, rx: null };

const clean = (m) => {
  if (!m || typeof m !== "object" || Array.isArray(m)) return EMPTY;
  const shown = m.shown && typeof m.shown === "object" ? m.shown : {}, byShown = m.byShown && typeof m.byShown === "object" ? m.byShown : {};
  return { ...m, shown, byShown };
};
// the map from KV, at most every 30 s per isolate (one read); a failed read keeps what was there
export async function handlesLoad(env, force = false) {
  const domain = env?.SITE_DOMAIN || "site.invalid";
  if (domain !== cache.domain) { cache.domain = domain; cache.map = EMPTY; cache.rx = null; cache.at = 0; }
  if (!force && cache.at && Date.now() - cache.at < TTL) return cache.map;
  if (!env?.RL?.get) return cache.map;
  try { handlesSet(await env.RL.get("handles", "json")); } catch {}
  return cache.map;
}
export const handlesNow = () => cache.map;
export function handlesSet(m) { cache.map = clean(m); cache.at = Date.now(); cache.rx = null; }
// is anyone shown under a name other than their id
export const anyRenamed = (m = cache.map) => Object.keys(m.shown || {}).some((id) => m.shown[id] !== id) || Object.keys(m.byShown || {}).some((n) => m.byShown[n] !== n);

export function handleInput(input, domain = "site.invalid") {
  const value = String(input || "").trim().toLowerCase().replace(/^[@＠]/, "");
  const suffix = "." + domain.toLowerCase();
  return value.endsWith(suffix) ? value.slice(0, -suffix.length) : value;
}
// id -> the name it goes by now
export function shownHandle(id, m = cache.map) {
  if (typeof id !== "string") return id;
  const s = m.shown?.[id];
  return typeof s === "string" && s ? s : id;
}
// a name (with or without @, any case, or <name>.<domain>) -> the id it stands for; anything else as it was given
export function resolveHandle(name, m = cache.map) {
  if (typeof name !== "string") return name;
  const n = handleInput(name, cache.domain);
  const id = m.byShown?.[n];
  return typeof id === "string" && id && id !== n ? id : name;
}

// ---- the same in running text: @<h>, <h>.<domain>, /a/<h>, /a2a/<h>, and a JSON field that holds a handle ----
const KEYS = "handle|h|me|pk|for|by|other|from|to|current";
// one pattern for any handle-shaped word in the four places a handle is written, looked up in the map afterwards (an
// alternation of every name gets slow to compile and to run with thousands of names; a token and a lookup cost the same
// with 10 names or 10,000). The lookup is exact: a word that is no one's name is left as it was.
const TOK = "[A-Za-z][A-Za-z0-9-]*[A-Za-z0-9]";
const tokenPattern = domain => `(?<![\\w.@\\-])(@)(${TOK})(?![\\w\\-])|(?<![\\w.\\-])()(${TOK})(?=\\.${domain}(?![\\w-]|\\.[a-z0-9]))|(\\/a(?:2a)?\\/)(${TOK})(?![\\w\\-])|("(?:${KEYS})"\\s*:\\s*")(${TOK})(?=")`;
function rxFor(pairs, flags) {
  if (!pairs.length) return null;
  const domain = cache.domain.split(".").map(label => /^[a-z0-9-]+$/i.test(label) ? label : "(?!)").join("\\.");
  return new RegExp(tokenPattern(domain), flags);
}
function rxs(m) {
  if (cache.rx && cache.rx.m === m) return cache.rx;
  const out = Object.entries(m.shown || {}).filter(([id, s]) => s && s !== id);
  const back = Object.entries(m.byShown || {}).filter(([n, id]) => id && n !== id);
  const r = { m, show: rxFor(out, "gi"), showTo: Object.fromEntries(out), resolve: rxFor(back, "gi"), resolveTo: Object.fromEntries(back) };
  if (m === cache.map) cache.rx = r;
  return r;
}
const swap = (rx, to) => (text) => text.replace(rx, (all, a1, h1, a2, h2, a3, h3, a4, h4) => {
  const [pre, h] = h1 !== undefined ? [a1, h1] : h2 !== undefined ? [a2, h2] : h3 !== undefined ? [a3, h3] : [a4, h4];
  const t = to[String(h).toLowerCase()];
  return t ? `${pre}${t}` : all;
});
// ids in a text written as the names they go by now
export function showText(text, m = cache.map) {
  if (typeof text !== "string" || !text) return text;
  const r = rxs(m);
  return r.show ? swap(r.show, r.showTo)(text) : text;
}
// names in a text (now or before) written as the ids they stand for
export function resolveText(text, m = cache.map) {
  if (typeof text !== "string" || !text) return text;
  const r = rxs(m);
  return r.resolve ? swap(r.resolve, r.resolveTo)(text) : text;
}
// ---- a whole value (a JSON body, a tool call's arguments, a payload for an app) ----
const KEYSET = new Set(KEYS.split("|"));
function walk(v, str, one, key = "") {
  if (typeof v === "string") return KEYSET.has(key) || key === "handles" ? one(v) : str(v);
  if (Array.isArray(v)) { let ch = false; const o = v.map((x) => { const y = walk(x, str, one, key === "handles" ? "handles" : ""); if (y !== x) ch = true; return y; }); return ch ? o : v; }
  if (!v || typeof v !== "object" || Object.getPrototypeOf(v) !== Object.prototype) return v;
  let ch = false;
  const o = {};
  for (const [k, x] of Object.entries(v)) { const y = walk(x, str, one, k); if (y !== x) ch = true; o[k] = y; }
  return ch ? o : v;
}
// what goes out on a chat app (Loop, Feishu, DingTalk, WeChat customer service), never the web page: markers a page
// reads and hides (" [[gather:<id>]]") are taken out, since a chat app would show them as written. Every channel's
// send runs its text through this, after the names
export const IM_MARKS = /\s?\[\[gather:[a-f0-9]{6,32}\]\]/g;
export function imHide(v) {
  if (typeof v === "string") return v.includes("[[gather:") ? v.replace(IM_MARKS, "") : v;
  if (Array.isArray(v)) return v.map(imHide);
  if (!v || typeof v !== "object" || Object.getPrototypeOf(v) !== Object.prototype) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, imHide(x)]));
}
// out: a handle field shown as its name, every text with its ids shown as names
export function showDeep(v, m = cache.map) {
  if (!anyRenamed(m)) return v;
  return walk(v, (s) => showText(s, m), (s) => s.startsWith("@") ? `@${shownHandle(s.slice(1), m)}` : m.shown?.[s] ? shownHandle(s, m) : showText(s, m));
}
// in: a string that is just a name (any field) becomes the id; names inside texts too
export function resolveDeep(v, m = cache.map) {
  if (!anyRenamed(m)) return v;
  const one = (s) => {
    const id = resolveHandle(s, m);
    if (id === s) return resolveText(s, m);
    return /^[@＠]/.test(s.trim()) ? `@${id}` : id;
  };
  return walk(v, one, one);
}
// a response body (JSON or a page) as it goes out
export function showBody(text, json, m = cache.map) {
  if (!anyRenamed(m) || typeof text !== "string") return text;
  if (json) { try { return JSON.stringify(showDeep(JSON.parse(text), m)); } catch {} }
  return showText(text, m);
}
// a request's URL as the ids: <name>.<domain>, /a/<name>/…, /a2a/<name>, and the handle in /admin/<what>/<name>…;
// null when nothing in it is a name someone goes by
export function resolveUrl(raw, m = cache.map, reserved = () => false, domain = "site.invalid") {
  if (!anyRenamed(m)) return null;
  const u = new URL(raw);
  let moved = false;
  const [label, ...suffix] = u.hostname.split(".");
  const sub = suffix.join(".") === domain ? label : null;
  if (sub && !reserved(sub)) { const id = resolveHandle(sub, m); if (id !== sub) { u.hostname = `${id}.${domain}`; moved = true; } }
  const pm = u.pathname.match(/^\/(a|a2a)\/([\w-]+)(\/.*)?$/) || u.pathname.match(/^\/(admin\/[\w-]+)\/([\w-]+)(\/.*)?$/);
  if (pm) { const id = resolveHandle(pm[2], m); if (id !== pm[2]) { u.pathname = `/${pm[1]}/${id}${pm[3] || ""}`; moved = true; } }
  return moved ? u.toString() : null;
}

// ---- a rename: only the map changes ----
// the map with <id> shown as <to>: the name it went by before stays its own (byShown), a name that is someone else's
// is refused. to === id: back to the handle it was built with (no entry in shown). Pure: a new map, or {error}
export function shownEdit(map, id, to) {
  const m = clean(map);
  const holder = m.byShown[to];
  if (holder && holder !== id) return { error: "handle_taken" };
  const prev = shownHandle(id, m);
  const shown = { ...m.shown }, byShown = { ...m.byShown };
  if (to === id) delete shown[id]; else { shown[id] = to; byShown[to] = id; }
  if (prev !== id) byShown[prev] = id;
  return { map: { shown, byShown, at: new Date().toISOString() }, from: prev };
}
// The map's own copy is the registry object's storage (key "handles"), which reads back what was just written; KV
// "handles" is only the copy it publishes for every isolate to read (handlesLoad, 30 s cache), which can lag a minute
// behind, so two renames a few seconds apart could build on a stale copy. A rename reads and edits the registry's copy
// only.
export async function shownStored(storage, kv) {
  let m = await storage.get("handles");
  if (m === undefined || m === null) {
    // first use: whatever KV has (written by an earlier version), kept from now on in the registry's own storage
    m = clean(await kv.get("handles", "json").catch(() => null));
    m = { shown: { ...m.shown }, byShown: { ...m.byShown } };
    await storage.put("handles", m);
  }
  return clean(m);
}
// one rename, inside the registry's one-edit-at-a-time queue: the same check and the edit on the stored copy, then the
// stored copy written and published. The answer is what was stored: {ok, same?, from, map} or {error}
export async function shownCommit(storage, kv, id, to) {
  const cur = await shownStored(storage, kv);
  if (shownHandle(id, cur) === to) return { ok: true, same: true, from: to, map: cur };
  const r = shownEdit(cur, id, to);
  if (r.error) return r;
  await storage.put("handles", r.map);
  await kv.put("handles", JSON.stringify(r.map));
  return { ok: true, from: r.from, map: r.map };
}
// many renames in one write: each pair checked and edited on the stored copy as shownCommit does one, then the copy written
// and published once. -> {ok, done:[{id,to}], refused:[{id,to,error}], map}
export async function shownCommitMany(storage, kv, pairs) {
  let cur = await shownStored(storage, kv);
  const done = [], refused = [];
  for (const { id, to } of pairs || []) {
    if (shownHandle(id, cur) === to) continue;
    const r = shownEdit(cur, id, to);
    if (r.error) { refused.push({ id, to, error: r.error }); continue; }
    cur = clean(r.map); done.push({ id, to });
  }
  if (done.length) { await storage.put("handles", cur); await kv.put("handles", JSON.stringify(cur)); }
  return { ok: true, done, refused, map: cur };
}
// one bot folded into another: <from> and every name it went by become names of <to>, as a rename's old names are
// (byShown), so an @mention, a link, a tool call or a card reaches <to>, and nobody else can take <from>. <from> is shown
// as nothing of its own any more (no shown entry); <to> keeps the name it goes by. Pure: {map, names} or {error}
export function shownAlias(map, from, to) {
  const m = clean(map);
  if (!HANDLE.test(String(from || "")) || !HANDLE.test(String(to || "")) || from === to) return { error: "bad_handle" };
  // <to> must be a bot's id, not a name another bot goes by; <from> not a name of a third bot
  if (m.byShown[to] && m.byShown[to] !== to) return { error: "to_is_a_name", holder: m.byShown[to] };
  if (m.byShown[from] && m.byShown[from] !== from && m.byShown[from] !== to) return { error: "handle_taken", holder: m.byShown[from] };
  const shown = { ...m.shown }, byShown = { ...m.byShown };
  const names = [...new Set([from, ...Object.keys(byShown).filter((n) => byShown[n] === from), ...typeof shown[from] === "string" && shown[from] ? [shown[from]] : []])];
  for (const n of names) byShown[n] = to;
  delete shown[from];
  return { map: { shown, byShown, at: new Date().toISOString() }, names };
}
// shownAlias inside the registry's one-edit-at-a-time queue, on its stored copy, then published (as shownCommit)
export async function shownAliasCommit(storage, kv, from, to) {
  const cur = await shownStored(storage, kv);
  if (cur.byShown[from] === to && cur.shown[from] === undefined && !Object.values(cur.byShown).includes(from)) return { ok: true, same: true, names: [], map: cur };
  const r = shownAlias(cur, from, to);
  if (r.error) return r;
  await storage.put("handles", r.map);
  await kv.put("handles", JSON.stringify(r.map));
  return { ok: true, names: r.names, map: r.map };
}
// is <to> free for <id> to go by: not reserved, not another bot's id or a listed, held or preset handle, not a name
// someone else goes or went by, not held or retired in the identity store (unless held for this same bot)
// d: {reserved(h), isBot(h), identity(op, input) | null}
export async function shownTaken(env, id, to, d, map = cache.map) {
  if (to === id) return null;
  const m = clean(map);
  if (m.byShown[to]) return m.byShown[to] === id ? null : "shown";
  if (m.shown[to] !== undefined) return "bot";
  if ((await env.RL.get("dir", "json").catch(() => null) || []).some((x) => x?.handle === to)) return "dir";
  if (await env.RL.get(`unlisted:${to}`)) return "unlisted";
  if ((await env.RL.get("presets", "json").catch(() => null) || {})[to]) return "preset";
  if (await d.isBot(to)) return "bot";
  if (d.identity) {
    const s = await d.identity("handleStatus", { handle: to });
    if (s?.retired && s.heldFor !== id) return "retired";
    const b = await d.identity("bindingsOf", { handle: to });
    if (b?.bindings?.length) return "bound";
  }
  return null;
}
// renameShown(env, {id, to, contact, admin}, d): the bot <id> (or a name it goes by) is shown as <to> from now on.
// Only the contact that owns it (d.ownerOf(contact) === id, or KV ownerc:<id>), unless admin (the operator). Writes
// the identity store's hold on the new name (d.identity "holdHandle") and then the map, once, through d.edit(id, to)
// (the registry's one-edit-at-a-time queue runs shownEdit and writes KV "handles"). Nothing else is written. The same
// call again changes nothing.
// d: {reserved, isBot, identity, ownerOf, current() the registry's stored map, edit(id, to) -> shownCommit's answer}
// -> {ok, id, from, handle, same?} | {error}
export async function renameShown(env, o, d) {
  const map = clean(d.current ? await d.current() : await handlesLoad(env, true));
  const raw = String(o.id || "").trim().toLowerCase().replace(/^[@＠]/, "");
  const id = resolveHandle(raw, map);
  const to = handleInput(o.to, env.SITE_DOMAIN);
  if (!HANDLE.test(id)) return { error: "bad_handle", handle: id };
  if (!HANDLE.test(to) || d.reserved(to)) return { error: "bad_handle", handle: to };
  // the test accounts' prefix (instant/flags.js isQuiet) is never a real person's: a rename into it only from the admin path
  if (!o.admin && SIM_PREFIX.test(to)) return { error: "bad_handle", handle: to };
  if (!o.admin) {
    const c = String(o.contact || "");
    const own = !!c && (await Promise.resolve(d.ownerOf(c)).catch(() => null) === id || await env.RL.get(`ownerc:${id}`) === c);
    if (!own) return { error: "not_owner" };
  }
  if (shownHandle(id, map) === to) return { ok: true, id, from: to, handle: to, same: true };
  if (!await d.isBot(id)) return { error: "not_found", handle: id };
  const why = await shownTaken(env, id, to, d, map);
  if (why) return { error: "handle_taken", handle: to, why };
  if (d.identity && to !== id) {
    const r = await d.identity("holdHandle", { handle: to, for: id });
    if (r && r.ok === false) return { error: "handle_taken", handle: to, why: r.error };
  }
  const r = await d.edit(id, to);
  if (!r || r.error) return { error: r?.error || "rename_failed", handle: to };
  if (r.map) handlesSet(r.map);
  // what the registry stored: the name it goes by now, from its own copy
  const now = shownHandle(id, clean(r.map));
  if (now !== to) return { error: "rename_failed", handle: to };
  return { ok: true, id, from: r.from, handle: now, ...r.same ? { same: true } : {} };
}
