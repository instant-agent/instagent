// Leaving out one's own organisation (11-28 walk 2.2, the user: "排除自己单位这个能力后端要支持" / "排除自己单位这个是用检索字段去控制的。
// 而且是双向的"). A person's setting, kept by handle in KV dir:noorg ({handle: {at, words}}), set and lifted by the rules they
// state in chat (the judge's standing no_own_org). It is held at retrieval from the directory's affiliation field, never by a
// model after ranking, and from both sides: while A has it on, A's search leaves out people of A's organisation, and their
// searches leave out A.

export const NOORG_KEY = "dir:noorg";

// the organisations an affiliation line names, lower case, punctuation folded ("Alibaba · Qwen" → ["alibaba", "qwen"])
export function orgsOf(aff) {
  return String(aff || "").split(/\s*(?:[·•|;,/]|\s-\s|\s–\s|\(|\))\s*/).map((x) => x.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, " ").trim()).filter((x) => x.length >= 2);
}
// the same organisation: one name equal to the other, or the other's first whole words ("google" and "google deepmind")
export function sameOrg(a, b) {
  const A = orgsOf(a), B = orgsOf(b);
  if (!A.length || !B.length) return false;
  const near = (x, y) => x === y || y.startsWith(`${x} `) || x.startsWith(`${y} `);
  return A.some((x) => B.some((y) => near(x, y)));
}

export async function noOrgSet(env) {
  if (env.INTERCONTEXT_NETWORK === "off") return {};
  const x = await env.RL.get(NOORG_KEY, "json").catch(() => null);
  return x && typeof x === "object" ? x : {};
}
export async function setNoOrg(env, handle, on, words = "") {
  if (env.INTERCONTEXT_NETWORK === "off") return false;
  const h = String(handle || "").toLowerCase();
  if (!h) return false;
  const cur = await noOrgSet(env);
  if (on) cur[h] = { at: Date.now(), words: String(words || "").slice(0, 200) };
  else if (cur[h]) delete cur[h];
  else return false;
  await env.RL.put(NOORG_KEY, JSON.stringify(cur));
  return true;
}

// a filter for one asker's search: false for someone it leaves out. askerOn: this search asks for it (a one-off
// condition or the standing rule); set: everyone's setting (the asker's own, and the other side's)
export function ownOrgGate({ asker, askerAff, askerOn = false, set = {} }) {
  const me = String(asker || "").toLowerCase(), mine = askerOn || !!set[me];
  if (!String(askerAff || "").trim()) return () => true;
  return (e) => !((mine || !!set[String(e?.handle || "").toLowerCase()]) && sameOrg(askerAff, e?.affiliation));
}

// the same, for two people put in front of each other (a suggestion card, a gathering, an invite list): false while either
// has it on and they share an organisation. affOf: handle → their affiliation line
export async function orgPairGate(env, affOf) {
  const set = await noOrgSet(env);
  const on = (h) => !!set[String(h || "").toLowerCase()];
  return (a, b) => !((on(a) || on(b)) && sameOrg(affOf(a), affOf(b)));
}
// affiliation by handle from the directory, for orgPairGate
export const dirAff = (dir) => { const m = new Map((dir || []).map((e) => [e.handle, e.affiliation || ""])); return (h) => m.get(h) || ""; };

// an older rule kept in words ("not from my own organisation", set before the setting existed): read once per wording
// by a model (decide: Jev, typed yes/no), the verdict kept by its words (KV ownorgq:<words>, 90 days). Yes: the rule
// means the asker's own organisation, so it becomes the setting (11-29, main for the user: converted lazily, when the
// person's rule is read on a turn; never a batch rewrite)
export async function ownOrgWords(env, words, decide) {
  const w = String(words || "").trim().toLowerCase().slice(0, 160);
  if (!w) return false;
  const k = `ownorgq:${w}`, kept = await env.RL.get(k).catch(() => null);
  if (kept === "yes" || kept === "no") return kept === "yes";
  const r = await decide({ condition: w }, { own: { type: "noul", instructions: "A person set this condition for every later search of people. Does it mean leaving out people of the person's own organisation (their company, lab, university or team)?", criteria: { true: "It leaves out the searcher's own organisation or colleagues, in any words.", false: "It leaves out something else (students, recruiters, a named company that is not said to be their own, a field, a city)." } } });
  const p = r?.ok ? +(r.answers?.own?.noul ?? 0.5) : null;
  if (p === null) return false;
  const yes = p >= 0.7;
  await env.RL.put(k, yes ? "yes" : "no", { expirationTtl: 90 * 86400 }).catch(() => {});
  return yes;
}
