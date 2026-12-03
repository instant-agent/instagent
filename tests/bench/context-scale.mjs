// Baseline for how the Context Container's local work grows with size (11-27, q/instant-context-scale).
// Nothing here calls a model, a channel or Cloudflare: people and material are generated, Workers AI is a stand-in.
// It times the real module functions on that data:
//   1. context/retrieval.js  materialEvidence / retrieveMaterial  over one person's chunks (SQLite rows, vec as JSON)
// Run from the repository root:
//   node --expose-gc --max-old-space-size=6144 tests/bench/context-scale.mjs            (table)
//   node --expose-gc --max-old-space-size=6144 tests/bench/context-scale.mjs --json     (numbers only)
// Local Node on a laptop is faster than a Worker isolate; read the numbers as growth with size and against the two hard
// limits printed beside them (KV value 25 MiB, Worker memory 128 MB), not as production latency.
import { DatabaseSync } from "node:sqlite";
import { performance } from "node:perf_hooks";
import { materialEvidence, retrieveMaterial } from "../../relink-relay/live/context/retrieval.js";
import { setLogSink } from "../../relink-relay/live/observability.js";

const DIM = 1024;
const CHUNK_TIERS = [20, 100, 500, 2000];
const asJson = process.argv.includes("--json");
if (asJson) setLogSink(record => console.error(JSON.stringify(record)));

// deterministic numbers, so two runs build the same data
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const vector = (r) => { const v = new Array(DIM); for (let i = 0; i < DIM; i++) v[i] = r() * 2 - 1; return v; };
const WORDS = "agent safety retrieval robot policy diffusion graph language vision benchmark sparse reward memory planning alignment tokenizer climbing sydney hiring postdoc".split(" ");
const prose = (r, chars) => { let s = ""; while (s.length < chars) s += WORDS[Math.floor(r() * WORDS.length)] + " "; return s.slice(0, chars); };
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
async function timed(fn, runs) {
  const ms = [];
  let last;
  for (let i = 0; i < runs; i++) { const t0 = performance.now(); last = await fn(); ms.push(performance.now() - t0); }
  return { ms: +median(ms).toFixed(1), first: +ms[0].toFixed(1), last };
}
const mb = (n) => +(n / 1048576).toFixed(1);

// Workers AI stand-in: the three models retrieval.js calls, answered at once
function fakeAI(r) {
  return { run: async (model, input) => {
    if (input.queries) return { data: input.queries.map(() => vector(r)) };
    if (input.documents) return { data: input.documents.map(() => vector(r)) };
    if (input.contexts) return { response: input.contexts.map((_, id) => ({ id, score: 1 / (id + 1) })) };
    return { response: JSON.stringify({ english_query: "agent safety", keywords: ["agent", "safety"] }) };
  } };
}

// one person's PersonAgent storage: the chunks table as person-agent.js makes it, in a local SQLite
function personStorage(chunks, seed) {
  const r = rng(seed), db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE chunks (id INTEGER PRIMARY KEY AUTOINCREMENT, source_id TEXT, project TEXT, url TEXT, idx INTEGER, role TEXT DEFAULT 'self', text TEXT, vec TEXT)");
  const ins = db.prepare("INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)");
  let bytes = 0;
  for (let i = 0; i < chunks; i++) {
    const vec = JSON.stringify(vector(r)), text = prose(r, 1200);
    bytes += vec.length + text.length;
    ins.run(`s${i >> 2}`, `Project ${i >> 2}`, `https://example.test/p${i >> 2}`, i & 3, "self", text, vec);
  }
  return { bytes, storage: { get: async () => null, sql: { exec: (q) => ({ toArray: () => db.prepare(q).all() }) } } };
}

async function benchRetrieval() {
  const out = [];
  for (const n of CHUNK_TIERS) {
    const { storage, bytes } = personStorage(n, 1000 + n), r = rng(7), env = { AI: fakeAI(r) }, q = vector(r);
    const runs = n >= 2000 ? 3 : 7;
    const evidence = await timed(() => materialEvidence(storage, q, 4, { self: true }), runs);
    const answer = await timed(() => retrieveMaterial(env, storage, "who works on agent safety", "Test Person", 6, "", { self: true }), runs);
    out.push({ chunks: n, stored_mb: mb(bytes), evidence_ms: evidence.ms, retrieve_ms: answer.ms, hits: answer.last.hits.length });
  }
  return out;
}

// the directory as dirPublish writes it: packed vectors, half of the people with a life line and its vector. Shaped on
// staging's own key (11-27: 5,208 people, 13.3 MB, 2,680 bytes a person, 2,695 with a life vector, ~590 bytes beside
// the vectors), read for its size and counts only
const table = (rows) => { const keys = Object.keys(rows[0]); return [`| ${keys.join(" | ")} |`, `|${keys.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${keys.map((k) => r[k]).join(" | ")} |`)].join("\n"); };
const result = { node: process.version, platform: `${process.platform}-${process.arch}`, retrieval: await benchRetrieval() };
if (asJson) console.log(JSON.stringify(result, null, 2));
else console.log(`${result.node} ${result.platform}\n\nOne person's material (context/retrieval.js)\n${table(result.retrieval)}`);
