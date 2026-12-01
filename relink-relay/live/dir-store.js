import { publishDirectorySnapshot, readDirectorySeed, readDirectorySnapshot } from "./dir-snapshot.js";
export { readDirectorySnapshot };

// The directory's vectors, packed (11-24, the user: all NeurIPS bots listed on staging, "这样有几千个人 真实一些").
// dir:full was ~22 KB a person, 97% of it the 1024-dim vector as JSON floats: 593 people made 13 MB, a few thousand would
// pass KV's 25 MiB value. A vector is now kept as int8 with one scale (v8: base64, vs), ~1.4 KB; cosine on the unpacked
// one differs from the float one by well under 0.01. An entry may still carry vec (older writes): vecOf reads either.
export function vecPack(v) {
  if (!Array.isArray(v) && !(v instanceof Float32Array)) return null;
  if (!v.length) return null;
  let m = 0;
  for (const x of v) m = Math.max(m, Math.abs(+x || 0));
  const vs = m / 127 || 1, b = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) b[i] = Math.max(-127, Math.min(127, Math.round((+v[i] || 0) / vs)));
  let s = "";
  const u = new Uint8Array(b.buffer);
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return { v8: btoa(s), vs };
}
// unpacked into a Float32Array (4 KB for 1024 dims) and not kept (11-29): it was a plain Array (~8 KB, numbers boxed as
// doubles) held in a module-level Map that cleared only past 20,000 entries. With 5,215 people on staging, each with a
// work and a life vector, that Map alone held ~80 MB, shared by every object in the isolate (128 MB), and a people
// search on WhatsApp reset the isolate mid-turn ("exceeded its memory limit"). Every reader only takes .length, indexes
// and cosine, which a typed array serves the same
function unpack(h, v8, vs) {
  const bin = atob(v8), out = new Float32Array(bin.length), s = +vs || 1;
  for (let i = 0; i < bin.length; i++) { const c = bin.charCodeAt(i); out[i] = (c > 127 ? c - 256 : c) * s; }
  return out;
}
export function vecOf(e) {
  if (!e) return null;
  if ((Array.isArray(e.vec) || e.vec instanceof Float32Array) && e.vec.length) return e.vec;
  if (!e.v8) return null;
  return unpack(e.handle, e.v8, e.vs);
}
// Life (11-26, testing: "Sydney, hiking or climbing after talks" showed table tennis and skating; of 53 Sydney people
// whose own line says hiking or climbing the best ranked 148th and Kai Yun, a climber, 1031st, with the closest 70 read):
// one vector of a whole profile is its work, and the few words of their life after it count for almost nothing. What
// follows "Life:" in their line gets a vector of its own (l8, ls), kept with a key of that text (lk) so a changed line
// never keeps an old one; a search reads each person by the closer of the two
export function lifeOf(e) {
  const m = /(?:^|\s)Life:\s*([\s\S]+)$/.exec(String(e?.blurb || ""));
  return m ? m[1].trim().slice(0, 600) : "";
}
export function lifeKey(t) {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) >>> 0;
  return t ? `${t.length}.${h.toString(36)}` : "";
}
export function lifeVecOf(e) {
  return e?.l8 && e.lk && e.lk === lifeKey(lifeOf(e)) ? unpack(`life|${e.handle}`, e.l8, e.ls) : null;
}
// an entry as stored: the vectors packed, never the floats; a life vector only while it is of the life line there now
export function entryPacked(e, vec, lvec) {
  const { vec: v0, v8: _a, vs: _b, lvec: lv0, l8: _c, ls: _d, lk: _e, ...rest } = e || {};
  const p = vecPack(vec ?? v0) || (e?.v8 ? { v8: e.v8, vs: e.vs } : null);
  const lk = lifeKey(lifeOf(e)), lp = lk ? vecPack(lvec ?? lv0) : null;
  const l = lp ? { l8: lp.v8, ls: lp.vs, lk } : lk && e?.l8 && e.lk === lk ? { l8: e.l8, ls: e.ls, lk } : null;
  return { ...rest, ...p || {}, ...l || {} };
}
// the directory with vectors to read (vec, lvec), whatever form they were stored in
export async function dirFullRead(env) {
  const all = await readDirectorySnapshot(env) || [];
  return all.map((e) => { const vec = e.vec?.length || !e.v8 ? e.vec : vecOf(e), lvec = lifeVecOf(e); return vec === e.vec && !lvec ? e : { ...e, vec, ...lvec ? { lvec } : {} }; });
}

// The directory lives in the registry object's own storage, a row a person (dr:<handle>), and KV dir:full / dir are
// written from those rows after each edit (11-24: edits read dir:full back from KV, which can be a minute behind, so
// builds one after another lost entries; the member lists moved to rows the same way, nodeMembersEditNow). st is the
// registry's storage; the rows are seeded once from KV.
export async function dirRows(st, env) {
  if (!await st.get("dr-seeded")) {
    // an unreadable or empty dir:full (a miss, a passing KV failure) never seeds: the edit fails and seeding is tried again
    // next time, so one bad read can never publish a directory of one (main's review, 11-24); a new environment with no
    // directory yet says so with DIR_SEED_EMPTY=on
    const cur = await readDirectorySeed(st, env);
    if (!Array.isArray(cur) || (!cur.length && env.DIR_SEED_EMPTY !== "on")) throw new Error("directory seed: dir:full unreadable or empty, not seeding");
    for (let i = 0; i < cur.length; i += 50) await st.put(Object.fromEntries(cur.slice(i, i + 50).filter((x) => x?.handle).map((x) => [`dr:${x.handle}`, entryPacked(x)])));
    await st.put("dr-order", cur.filter((x) => x?.handle).map((x) => x.handle));
    await st.put("dr-seeded", new Date().toISOString());
  }
  const out = [];
  let after;
  for (;;) {
    const page = await st.list({ prefix: "dr:", limit: 500, ...after ? { startAfter: after } : {} });
    if (!page.size) break;
    for (const [k, v] of page) { out.push(v); after = k; }
    if (page.size < 500) break;
  }
  return out;
}
export async function dirPublish(st, env) {
  const rows = await dirRows(st, env);
  const order = await st.get("dr-order") || [];
  const pos = new Map(order.map((h, i) => [h, i]));
  rows.sort((a, b) => (pos.get(a.handle) ?? 1e9) - (pos.get(b.handle) ?? 1e9));
  // never publish a directory much smaller than the one out there (a lost seed, a bad row read): one edit removes one
  const live = await env.RL.get("dir", "json");
  if (Array.isArray(live) && rows.length < live.length - 2) throw new Error(`directory publish refused: ${rows.length} rows against ${live.length} listed`);
  await st.put("dr-order", rows.map((x) => x.handle));
  await publishDirectorySnapshot(st, env, rows);
  return rows;
}
export async function upsertDirectoryNow(env, e, vec, st, lvec) {
  await dirRows(st, env);
  const order = (await st.get("dr-order") || []).filter((h) => h !== e.handle);
  await st.put(`dr:${e.handle}`, entryPacked(e, vec, lvec));
  await st.put("dr-order", [...order, e.handle]);
  await dirPublish(st, env);
}
// life vectors made for rows already there ({handle, lk, lvec}), one publish: a row whose line changed meanwhile is left
export async function dirLifeNow(env, items, st) {
  await dirRows(st, env);
  let n = 0;
  for (const x of items) {
    const cur = await st.get(`dr:${x.handle}`);
    if (!cur || lifeKey(lifeOf(cur)) !== x.lk) continue;
    await st.put(`dr:${x.handle}`, entryPacked(cur, null, x.lvec));
    n++;
  }
  if (n) await dirPublish(st, env);
  return n;
}
// a blurb with its life line replaced ('' takes it out); the rest as it was
export function withLife(blurb, life) {
  const base = String(blurb || "").replace(/\s*(?:\u2014\s*)?Life:\s*[\s\S]*$/, "").trim();
  const l = String(life || "").trim();
  return l ? `${base} \u2014 Life: ${l}` : base;
}
// entries' blurbs replaced (items [{handle, blurb}]); a life vector stays only while it is of the life line there now
// (entryPacked), so a changed line gets a new one from /admin/dir-life and an emptied one has none
export async function dirBlurbNow(env, items, st) {
  await dirRows(st, env);
  let n = 0;
  for (const x of items) {
    const cur = await st.get(`dr:${x.handle}`);
    if (!cur || typeof x.blurb !== "string" || cur.blurb === x.blurb) continue;
    await st.put(`dr:${x.handle}`, entryPacked({ ...cur, blurb: x.blurb }, null, null));
    n++;
  }
  if (n) await dirPublish(st, env);
  return n;
}
export async function removeFromDirectoryNow(env, handle, st) {
  await dirRows(st, env);
  await st.delete(`dr:${handle}`);
  await dirPublish(st, env);
}
