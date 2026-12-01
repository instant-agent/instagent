#!/usr/bin/env node
// Builds invented sim accounts qa-sim-0001… on staging, in the closed node "sim-lab" (co-members only, so no real
// asker reaches them). Handles starting "qa-sim-" are quiet on staging (QUIET_PREFIX): their knocks and notes never
// reach real people and they stay out of real people's results. Each sim gets a distinct invented persona and a
// claim code derived from the ops key, so nothing needs storing.
// Usage: node tests/staging-eval/create-sims.mjs --from 1 --to 50 [--node sim-lab]
// Cost: each build runs the bot's own model steps (a few cents); about 1.5 s spacing for KV write limits.
import { RELAY, simCode, rfetch } from "./lib.mjs";

const argv = process.argv.slice(2);
const ONLY_GRANT = process.argv.includes("--grant-only");   // set the grant on sims built before /admin/grant existed
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const FROM = Number(opt("--from", 1)), TO = Number(opt("--to", 10)), NODE = opt("--node", "sim-lab");
if (TO - FROM > 300) { console.error("at most 300 per run"); process.exit(2); }

const put = async (path, body) => {
  const r = await rfetch(RELAY + path, { method: "PUT", headers: { "content-type": "application/json", "x-relay-key": process.env.STAGING_OPS_KEY, "User-Agent": "staging-eval" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return { status: r.status, ...JSON.parse(t || "{}") }; } catch { return { status: r.status, raw: t.slice(0, 200) }; }
};

// distinct invented personas: topic × stage × city × hobby, deterministic per number
const TOPICS = ["agent memory", "reinforcement learning for robots", "AI safety and alignment", "multimodal models", "retrieval and search agents",
  "LLM evaluation and benchmarks", "efficient inference", "graph learning", "AI for science", "coding agents", "world models", "speech and audio",
  "privacy and federated learning", "causal inference", "human-AI interaction", "optimization theory"];
const STAGES = [["PhD student", "student"], ["postdoc", "postdoc"], ["research scientist in industry", "industry"], ["assistant professor", "faculty"], ["master's student", "student"], ["engineering lead at a startup", "industry"]];
const CITIES = ["Sydney", "Atlanta", "Paris", ""];
const HOBBIES = ["hiking", "rock climbing", "table tennis", "photography", "running", "board games", "cooking", "chess", "cycling", "music"];
const SEEK = ["collaborators", "an internship", "a postdoc position", "people to hire", "feedback on a paper", "friends to explore the city with"];
function persona(i) {
  const t = TOPICS[i % TOPICS.length], [stage, kind] = STAGES[(i * 7) % STAGES.length], city = CITIES[(i * 3) % CITIES.length];
  const hobby = HOBBIES[(i * 5) % HOBBIES.length], seek = SEEK[(i * 11) % SEEK.length];
  return { t, stage, kind, city, hobby, seek };
}

console.log("node", JSON.stringify(await put(`/admin/node/${NODE}`, {
  name: "Sim lab", scope: "node", venue: "", window: "",
  context: "A closed test node of invented sim accounts (qa-sim-*), for scripted round-trip tests on staging. Nobody real is in it.",
})));
for (let n = FROM; n <= TO; n++) {
  const h = `qa-sim-${String(n).padStart(4, "0")}`, p = persona(n), name = `Sim ${String(n).padStart(4, "0")}`;
  const text = `${name} is an invented test persona on the staging network (not a real person). ${name} is a ${p.stage} working on ${p.t}` +
    `${p.city ? `, attending NeurIPS 2026 in ${p.city}` : ""}. ${name} is looking for ${p.seek}, and outside work enjoys ${p.hobby}.`;
  if (ONLY_GRANT) { console.log(h, "grant", (await put(`/admin/grant/${h}`, { preset: "standard" })).status); continue; }
  const a = await put(`/admin/agent/${h}?node=${NODE}`, { handle: h, name, affiliation: "Sim lab (invented)", city: p.city, focus: `${p.t} (${p.stage})`,
    sources: [{ label: "Test persona (invented, staging only)", url: "", id: "S1", role: "self", text }] });
  const g = await put(`/admin/grant/${h}`, { preset: "standard" });   // a knock waits for accept instead of connecting at once
  const code = simCode(h);
  const c = await put(`/admin/code/${code}`, { node: NODE, handle: h });
  const w = await put(`/admin/wanted/${code}`, { name, org: "Sim lab (invented)", talk: "staging only", photo: "", zh: false, handle: h });
  console.log(h, p.t, "|", p.stage, "|", p.city || "-", "| agent", a.status, "grant", g.status, "code", c.status, "wanted", w.status);
  await new Promise((r) => setTimeout(r, 1500));
}
console.log(`done: qa-sim-${String(FROM).padStart(4, "0")} … qa-sim-${String(TO).padStart(4, "0")} in ${NODE}. Update "qa_sims" in sims.json.`);
