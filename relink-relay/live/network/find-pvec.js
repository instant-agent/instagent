// People recalled from Vectorize, not from every directory vector in memory (STACK_PVEC, data step 3 of
// docs/PERSON-MASTER.md; staging only). Until now find read dir:full and unpacked each person's int8 work and life vector
// into a Float32Array, 5,215 people on staging, and a search could reset the isolate (#267). With the flag on, find reads
// the light directory (KV dir, no vectors) for its filters, and the stack asks the index people-persons-staging (the same
// qwen3 vectors as dir:full, namespace "work" | "life", metadata {handle}) for the closest people of each part.
// Keyed by the directory handle, not the master's pid (11-30, the user: a prebuilt bot enters the person master only once
// its person confirms, so most of the directory has no pid): ids personVecId(handle, side) = h:<40 hex of sha256(handle)>:
// <side> (Vectorize ids are at most 64 bytes); the handle itself is the metadata, read back from every match.
// What is approximate against the in-memory path:
//   - each list is the index's top PVEC.TOP_K (100, Vectorize's cap without values) per namespace, not everyone ranked;
//   - the asker's background (bgv) adds 0.3 * its score only for people in its own top 100 on "work";
//   - the asker's own topic lift (ownLift) likewise only for people in each topic's top 100 on "work";
//   - a life vector is the one loaded with the index; a life line changed since is read by its old vector until reloaded.
// Any failed index call makes the search use the old in-memory path from there on (logged once).
import { createLogger } from "../observability.js";
const log = createLogger("relink-relay", "relink-relay/live/network/find-pvec.js");

// KW_N: the most keyword hits outside the index's lists whose own vectors are fetched for their exact score, a search;
// EXTRA_Q: the most phrase vectors (a part's keywords) queried beside the parts' own, a search
export const PVEC = { TOP_K: 100, GET_N: 20, KW_N: 60, EXTRA_Q: 6 };

// a person's vector id on one side: stable, 47 bytes whatever the handle (the backfill, pool/person_vectors.mjs, writes these)
export async function personVecId(handle, side) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(handle))));
  return `h:${[...d.slice(0, 20)].map((b) => b.toString(16).padStart(2, "0")).join("")}:${side}`;
}

// the phrases recalled beside each part's own text: its keywords, not the same as its text or as one already taken, taken
// from the parts in turn (the first keyword of each part, then the second...), at most PVEC.EXTRA_Q -> [{part, text}]
export function pvecPhrases(parts) {
  const seen = new Set((parts || []).map((p) => String(p?.text || "").trim().toLowerCase())), out = [];
  const lists = (parts || []).map((p) => (Array.isArray(p?.keywords) ? p.keywords : []).map((k) => String(k || "").trim()).filter((k) => k.length >= 2));
  for (let r = 0; out.length < PVEC.EXTRA_Q && lists.some((l) => l.length > r); r++) {
    for (let i = 0; i < lists.length && out.length < PVEC.EXTRA_Q; i++) {
      const k = lists[i][r];
      if (!k || seen.has(k.toLowerCase())) continue;
      seen.add(k.toLowerCase());
      out.push({ part: i, text: k.slice(0, 300) });
    }
  }
  return out;
}

// on when STACK_PVEC = "on" and the index is bound; the compare's pvec true|false decides for one search
export function pvecOn(env, flags = {}) {
  const bound = !!env?.PEOPLE_PVEC;
  if (typeof flags?.pvec === "boolean") return flags.pvec && bound;
  return bound && String(env?.STACK_PVEC || "").trim().toLowerCase() === "on";
}

// the namespaces a part is read on, by the same side rule as near(): life on the life vector, work on the work vector,
// both on both (the closer counts)
export function namespacesOf(side) {
  return side === "life" ? ["life"] : side === "work" ? ["work"] : ["work", "life"];
}

const vecArg = (v) => Array.isArray(v) ? v : Array.from(v || []);

export function pvecSource(env) {
  const index = env.PEOPLE_PVEC;
  // handle -> the best score on the side's namespaces (cosine, as near() reads it); a match without its handle is left out
  async function near(vec, side) {
    const lists = await Promise.all(namespacesOf(side).map((ns) => index.query(vecArg(vec), { topK: PVEC.TOP_K, namespace: ns, returnMetadata: "indexed" }).then((r) => r?.matches || [])));
    const out = new Map();
    for (const m of lists.flat()) {
      const s = +m.score, h = m.metadata?.handle;
      if (!Number.isFinite(s) || !h) continue;
      if (!out.has(String(h)) || out.get(String(h)) < s) out.set(String(h), s);
    }
    return out;
  }
  // handle -> their vector on one namespace, only for these people (PVEC.GET_N ids a call)
  async function vectors(handles, ns = "work") {
    const hs = [...new Set(handles.filter(Boolean))], byId = new Map();
    for (const h of hs) byId.set(await personVecId(h, ns), h);
    const ids = [...byId.keys()], out = new Map();
    for (let i = 0; i < ids.length; i += PVEC.GET_N) {
      for (const v of await index.getByIds(ids.slice(i, i + PVEC.GET_N)) || []) {
        const h = byId.get(v?.id);
        if (h && v.values?.length) out.set(h, v.values);
      }
    }
    return out;
  }
  return { near, vectors };
}

// the asker's own topic lift without vectors in memory: per topic, w * its score for the people in its top 100 on "work"
// (ownLift's max over topics, never below 0); null when the index fails (no topic lift for this search)
export async function pvecTopicLift(pv, own, tv) {
  if (!pv || !own?.topics?.length || !tv?.length) return null;
  try {
    const maps = await Promise.all(tv.map((v) => v ? pv.near(v, "work") : new Map()));
    const out = new Map();
    maps.forEach((m, i) => { const w = own.topics[i]?.w || 0; for (const [h, s] of m) out.set(h, Math.max(out.get(h) || 0, w * s)); });
    return out;
  } catch (e) {
    log.warn("pvec topic lift failed", 98, e);
    return null;
  }
}

export function pvecFailed(where, e) {
  log.warn(`pvec ${where} failed, in-memory path for this search`, 104, e);
}
