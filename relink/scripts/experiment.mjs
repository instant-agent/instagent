#!/usr/bin/env node
// Intent experiment on the test pool (the operator controls every test address).
//
//   ADMIN_KEY=… node scripts/experiment.mjs [poolDir] --base URL [--n all] [--rounds 8] [--seed 7] [--assume-control] [--reset]
//
// 0. (--reset) close the previous experiment's event intents and owner-typed seeking/offering
// 1. (--assume-control) give every pool address an operator proof → network-visible
// 2. pick n addresses at random, each with a random aspect (job, hire, hard skill… not only
//    research) and a random style (sparse or detailed), and have the LLM write them an
//    owner-confirmed seeking + event intent; detailed ones carry an offer and private criteria
// 3. tick every hosted agent, round after round, until nothing moves
// 4. export intents, interest sets, dialogues with every turn, and owner outboxes

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Agent, fetch as ufetch } from "undici";
import { ASPECTS as INTENT_ASPECTS, NODE as NODE_DESC, handleOf } from "./neurips.mjs";
import { CITIES, SOCIAL_ASPECTS, SOCIAL_WEIGHTS, loadParties, partiesFor } from "./social.mjs";

// One tick can run for many minutes at 60 people (triage, then one assessment per pick):
// no client-side timeout, and a failed request is reported instead of ending the run.
const dispatcher = new Agent({ headersTimeout: 0, bodyTimeout: 0 });

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const POOL = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) || "../Intercontext/relink-relay/pool/agents";
const BASE = opt("base", "http://127.0.0.1:8800");
const N_OPT = opt("n", "all"), ROUNDS = Number(opt("rounds", "8")), SEED = Number(opt("seed", "7"));
// --mode social: same people, off-hours interests instead of work intents (scripts/social.mjs).
const MODE = opt("mode", "intent");
const CITY_OPT = opt("city", null);
const ASPECTS = MODE === "social" ? SOCIAL_ASPECTS : INTENT_ASPECTS;
const PARTIES = MODE === "social" ? loadParties() : { file: null, parties: [] };
const NODE = NODE_DESC.id;
const KEY = process.env.ADMIN_KEY;
if (!KEY) { console.error("ADMIN_KEY is required"); process.exit(1); }

let s = SEED;
const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const shuffle = (a) => a.map((x) => [rand(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);

async function req(method, path, { token, body, admin } = {}) {
  const h = { "content-type": "application/json" };
  if (admin) h["x-admin-key"] = KEY;
  if (token) h.authorization = `Bearer ${token}`;
  try {
    const r = await ufetch(BASE + path, { method, headers: h, body: body && JSON.stringify(body), dispatcher });
    const t = await r.text();
    try { return { status: r.status, data: JSON.parse(t) }; } catch { return { status: r.status, data: t }; }
  } catch (e) {
    return { status: 0, data: { error: "client", message: String(e?.cause?.code || e?.message || e) } };
  }
}
async function pool(items, k, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: k }, async () => { while (i < items.length) { const j = i++; out[j] = await fn(items[j]); } }));
  return out;
}

const EXTRA = opt("extra", null);          // another pool dir (e.g. the operator's own address)
const INCLUDE = (opt("include", "") || "").split(",").filter(Boolean);   // always given an intent
// Same handle rule as the seed script, so every pool file maps to the address it was seeded as.
const META = {};   // handle -> { city, affiliation, session, posts } from the pool file (social mode hints)
const dirHandles = (dir) => readdirSync(dir).filter((f) => f.endsWith(".json")).sort()
  .map((f) => { const d = JSON.parse(readFileSync(join(dir, f), "utf8")); const h = handleOf(d, f); if (h) {
    const posts = (d.sources || []).filter((s) => /^x posts|^x replies|^X bio|LinkedIn posts/i.test(s.label || "")).map((s) => s.text || "").join("\n").slice(0, 4000);
    META[h] = { city: String(d.city || "").toLowerCase() || null, affiliation: d.affiliation, session: d.session, posts }; }
    return h; }).filter(Boolean);
const handles = [...dirHandles(POOL), ...(EXTRA ? dirHandles(EXTRA) : [])];
const N = N_OPT === "all" ? handles.length : Number(N_OPT);

await req("PUT", `/admin/nodes/${NODE}/aspects`, { admin: true, body: { aspects: ASPECTS } });
if (args.includes("--reset")) {
  const r = await pool(handles, 6, async (h) => (await req("POST", `/admin/experiment/reset/${h}`, { admin: true })).data);
  console.log(`reset: closed ${r.reduce((a, x) => a + (x?.closed || 0), 0)} event intents`);
}

if (args.includes("--assume-control")) {
  await pool(handles, 6, (h) => req("POST", `/admin/addresses/${h}/proof`, { admin: true, body: { kind: "other", method: "admin" } }));
  console.log(`assumed control of ${handles.length} test addresses (now visible)`);
}

// Weighted towards what people chase on site, not only research collaboration.
const WEIGHTS = MODE === "social" ? SOCIAL_WEIGHTS : { "job-seeking": 4, hiring: 3, "hard-skill": 3, "build-together": 2, "co-author": 1, cofounder: 1, fundraising: 1, investing: 1, "compute-data": 1, "career-advice": 1, meetup: 1 };
const BAG = Object.entries(WEIGHTS).flatMap(([a, w]) => Array(w).fill(a));
const chosen = [...INCLUDE, ...shuffle(handles.filter((h) => !INCLUDE.includes(h))).slice(0, Math.max(0, N - INCLUDE.length))];
const assigned = await pool(chosen, 4, async (h) => {
  const aspect = BAG[Math.floor(rand() * BAG.length)];
  const style = rand() < 0.5 ? "sparse" : "detailed";
  let r;
  if (MODE === "social") {
    // The city is where this person actually presents (pool file); --city overrides; otherwise weighted.
    const city = CITY_OPT || META[h]?.city || (() => { const bag = CITIES.flatMap((c) => Array(c.w).fill(c.id)); return bag[Math.floor(rand() * bag.length)]; })();
    const parties = partiesFor(PARTIES.parties, city, 15, rand);
    const { city: _c, ...hints } = META[h] || {};
    r = await req("POST", `/admin/experiment/interest/${h}`, { admin: true, body: { node: NODE, aspect, style, city, parties, hints } });
    if (r.status !== 200) { console.log(`✗ interest ${h}: ${JSON.stringify(r.data).slice(0, 160)}`); return null; }
    console.log(`• ${h.padEnd(18)} ${city.padEnd(8)} ${aspect.padEnd(14)} ${style.padEnd(8)} ${r.data.topic}${r.data.parties?.length ? `  [${r.data.parties.join(",")}]` : ""}`);
    return r.data;
  }
  r = await req("POST", `/admin/experiment/intent/${h}`, { admin: true, body: { node: NODE, aspect, style } });
  if (r.status !== 200) { console.log(`✗ intent ${h}: ${JSON.stringify(r.data).slice(0, 160)}`); return null; }
  console.log(`• ${h.padEnd(18)} ${aspect.padEnd(14)} ${style.padEnd(8)} ${r.data.topic}`);
  return r.data;
});

const started = Date.now();
for (let round = 1; round <= ROUNDS; round++) {
  const res = await pool(shuffle(handles), 4, async (h) => (await req("POST", `/admin/agents/${h}/tick`, { admin: true })).data);
  const t = res.reduce((a, x) => ({ received: a.received + (x?.received || 0), assessed: a.assessed + (x?.assessed || 0), opened: a.opened + (x?.opened || 0) }), { received: 0, assessed: 0, opened: 0 });
  const errs = res.filter((x) => x?.error).length;
  console.log(`round ${round}: received ${t.received}, assessed ${t.assessed}, opened ${t.opened}${errs ? `, errors ${errs}` : ""}  (${Math.round((Date.now() - started) / 1000)}s)`);
  if (round > 1 && t.received === 0 && t.opened === 0) break;
}

// Export what each owner can see.
const out = { at: new Date().toISOString(), seed: SEED, mode: MODE, ...(MODE === "social" ? { parties_file: PARTIES.file } : {}), assigned: assigned.filter(Boolean), people: {} };
await pool(handles, 6, async (h) => {
  const token = (await req("POST", "/admin/tokens", { admin: true, body: { typ: "member", handle: h, sub: `h:${h}`, scopes: ["credential:read", "mailbox:read"], tier: "role_verified" } })).data.token;
  const beacon = (await req("GET", `/a/${h}/.well-known/andbot-beacon.json`)).data;
  const dialogues = (await req("GET", "/v0/me/dialogues", { token })).data.dialogues || [];
  for (const d of dialogues) d.turns = ((await req("GET", `/v0/me/dialogues/${d.thread}`, { token })).data.turns || [])
    .map((t) => ({ dir: t.dir, text: t.envelope.body.text, data: (t.envelope.body.parts || []).find((x) => x.kind === "data")?.data, outcome: t.envelope.outcome, assessment: t.envelope.assessment, from: t.envelope.from?.sub, reader: t.envelope.reader?.headline }));
  const intents = ((await req("GET", "/v0/me/intents", { token })).data.intents || []).filter((i) => i.kind === "event" && i.status === "active");
  for (const i of intents) i.interests = (await req("GET", `/v0/me/intents/${i.id}/interests`, { token })).data.interests;
  const outbox = (await req("GET", `/admin/agents/${h}/outbox`, { admin: true })).data.outbox;
  out.people[h] = { headline: beacon.headline, themes: (beacon.themes || []).map((t) => t.label), seeking: beacon.seeking, presence: beacon.presence, intents, dialogues, outbox };
});
mkdirSync("data/experiments", { recursive: true });
const file = `data/experiments/${out.at.slice(0, 10)}-seed${SEED}${MODE === "social" ? "-social" : ""}.json`;
writeFileSync(file, JSON.stringify(out, null, 2));
const all = Object.values(out.people);
// Only this run's dialogues: earlier runs' threads stay in the owners' history.
const runIntents = new Set(out.assigned.map((a) => a.intent));
const opened = all.flatMap((p) => p.dialogues.filter((d) => d.opened_by === "me" && runIntents.has(d.intent_id)));
console.log(JSON.stringify({
  intents: out.assigned.length,
  dialogues: opened.length,
  turns: opened.reduce((a, d) => a + d.turns.length, 0),
  outcomes: opened.reduce((a, d) => { const k = `${d.outcome?.mine?.decision || "-"}/${d.outcome?.theirs?.decision || "-"}`; a[k] = (a[k] || 0) + 1; return a; }, {}),
  triaged_out: all.reduce((a, p) => a + p.intents.reduce((b, i) => b + (i.interests || []).filter((x) => x.assessment?.stage === "triage").length, 0), 0),
  read_in_full: all.reduce((a, p) => a + p.intents.reduce((b, i) => b + (i.interests || []).filter((x) => x.assessment && x.assessment.stage !== "triage").length, 0), 0),
  turns_per_dialogue: opened.length ? Math.round((opened.reduce((a, d) => a + d.turns.length, 0) / opened.length) * 10) / 10 : 0,
  owner_cards: all.reduce((a, p) => { for (const o of p.outbox) a[o.kind] = (a[o.kind] || 0) + 1; return a; }, {}),
  proposals_to_owners: all.reduce((a, p) => a + p.outbox.filter((o) => o.kind === "proposal").length, 0),
  file,
}, null, 2));
