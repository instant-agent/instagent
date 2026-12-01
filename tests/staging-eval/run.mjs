#!/usr/bin/env node
// Runs a scenario (tests/staging-eval/scenarios/*.json) on staging: one or many casts of sim accounts and
// stand-ins play a scripted exchange; every step's reply, trace and check result is written down.
// Usage: node tests/staging-eval/run.mjs <scenario.json> [--max-turns 200] [--parallel 4] [--out dir]
// See tests/staging-eval/README.md for the scenario format.
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { Sim, StandIn, admin, FORBIDDEN } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const file = argv.find((a) => a.endsWith(".json"));
if (!file) { console.error("usage: run.mjs <scenario.json> [--max-turns N] [--parallel N] [--out dir]"); process.exit(2); }
const S = JSON.parse(readFileSync(file, "utf8"));
const SJ = JSON.parse(readFileSync(join(here, "sims.json"), "utf8"));
const POOL = [...SJ.sims, ...Array.from({ length: SJ.qa_sims?.count || 0 }, (_, i) => ({ handle: `qa-sim-${String(i + 1).padStart(4, "0")}`, node: SJ.qa_sims.node }))];
const SIMSET = new Set(POOL.map((s) => s.handle));
const MAX_TURNS = Number(opt("--max-turns", S.max_turns || 200));
const PAR = Math.min(6, Number(opt("--parallel", S.parallel || 4)));        // the shared database tops out around 6
const COST_PER_TURN = 0.2;
const out = opt("--out", join("staging-eval-results", `${basename(file, ".json")}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}`));
mkdirSync(out, { recursive: true });

// ---- casts: who plays which role, each run of the script --------------------------------------
function casts() {
  if (Array.isArray(S.cast)) return S.cast;
  const g = S.cast_from_pool; if (!g) throw new Error("scenario needs cast or cast_from_pool");
  const roles = Object.keys(g.roles); const node = g.node || S.node;
  const free = POOL.filter((s) => !node || s.node === node).map((s) => s.handle);
  const per = roles.filter((r) => g.roles[r] === "sim").length;
  const n = Math.min(g.count, Math.floor(free.length / Math.max(per, 1)) * Math.max(1, g.reuse || 1));
  const list = [];
  for (let i = 0; i < n; i++) {
    const c = {};
    roles.forEach((r, j) => { c[r] = g.roles[r] === "sim" ? free[(i * per + j) % free.length] : { standin: g.roles[r].standin }; });
    list.push(c);
  }
  if (n < g.count) console.log(`note: asked for ${g.count} casts, the sim pool for ${node} allows ${n} without sharing an account in one cast`);
  return list;
}

function accountFor(spec) {
  if (typeof spec === "string") {
    if (!SIMSET.has(spec)) throw new Error(`${spec} is not a sim (tests/staging-eval/sims.json); to play a real person use {"standin": "<handle>"}`);
    return new Sim(spec, POOL.find((s) => s.handle === spec).node);
  }
  if (spec?.standin) { if (FORBIDDEN.has(spec.standin)) throw new Error(`refusing ${spec.standin}`); return new StandIn(spec.standin, S.node); }
  throw new Error(`bad cast entry ${JSON.stringify(spec)}`);
}
const fill = (s, acc) => String(s).replace(/\{(\w+)\.(handle|name|call)\}/g, (_, r, k) => { const a = acc[r]; if (!a) return _; return k === "handle" ? a.handle : k === "name" ? (a.person?.name || a.handle) : (a.person?.call || a.person?.name || a.handle); });

// ---- checks ------------------------------------------------------------------------------------
function check(expect, r) {
  if (!expect) return [];
  const bad = []; const reply = r.reply || ""; const j = r.judge || {}; const f = r.find || {};
  const has = (x) => reply.toLowerCase().includes(String(x).toLowerCase());
  for (const x of [].concat(expect.reply_has || [])) if (!has(x)) bad.push(`reply lacks "${x}"`);
  for (const x of [].concat(expect.reply_not || [])) if (has(x)) bad.push(`reply has "${x}"`);
  if (expect.reply_any && ![].concat(expect.reply_any).some(has)) bad.push(`reply has none of ${JSON.stringify(expect.reply_any)}`);
  if (expect.exit_to && r.exit?.to !== expect.exit_to) bad.push(`exit.to ${r.exit?.to} ≠ ${expect.exit_to}`);
  if (expect.searched === true && !r.find) bad.push("no search ran");
  if (expect.searched === false && r.find && Object.keys(r.find).length) bad.push("a search ran");
  if ("student" in expect && (f.student ?? null) !== expect.student) bad.push(`find.student ${f.student} ≠ ${expect.student}`);
  if ("city" in expect && (f.city ?? null) !== expect.city) bad.push(`find.city ${f.city} ≠ ${expect.city}`);
  if (expect.conflict && !(j.standing_conflict || []).length) bad.push("no standing_conflict");
  if (expect.cards_kind && r.cards?.kind !== expect.cards_kind) bad.push(`cards.kind ${r.cards?.kind} ≠ ${expect.cards_kind}`);
  if (expect.max_seconds && r.ms > expect.max_seconds * 1000) bad.push(`took ${(r.ms / 1000).toFixed(1)} s`);
  if (expect.http_error && !String(r.error || "").includes(String(expect.http_error))) bad.push(`expected HTTP ${expect.http_error}`);
  if (r.error && !expect.http_error) bad.push(r.error);
  return bad;
}
function checkConn(expect, v, peer) {
  const bad = []; const items = v?.items || [];
  const it = items.find((x) => !peer || String(x.id || "").includes(peer));
  if ("badge" in expect && (v?.badge ?? 0) < expect.badge) bad.push(`badge ${v?.badge} < ${expect.badge}`);
  if (expect.state && it?.state !== expect.state) bad.push(`state ${it?.state} ≠ ${expect.state}`);
  if (expect.dir && it?.dir !== expect.dir) bad.push(`dir ${it?.dir} ≠ ${expect.dir}`);
  return bad;
}

// ---- one cast through the script -----------------------------------------------------------------
let turns = 0, stopped = false;
const rows = [];
async function runCast(ci, cast) {
  const acc = {};
  for (const [role, spec] of Object.entries(cast)) acc[role] = accountFor(spec);
  const rec = { cast: ci, who: Object.fromEntries(Object.entries(acc).map(([r, a]) => [r, `${a.kind}:${a.handle}`])), steps: [], knocks: [] };
  try {
    const opened = new Set();                        // a handle played twice in one cast = two sessions of one person: reset it once
    for (const a of Object.values(acc)) { await a.open({ reset: !opened.has(a.handle) }); opened.add(a.handle); if (a.kind === "sim") turns++; }
    for (const [si, st] of (S.script || []).entries()) {
      if (stopped || turns >= MAX_TURNS) { stopped = true; rec.stopped = `max turns ${MAX_TURNS} reached`; break; }
      if (st.wait) { await new Promise((r) => setTimeout(r, st.wait * 1000)); continue; }
      const a = acc[st.who]; if (!a) throw new Error(`step ${si + 1}: no role ${st.who}`);
      let row;
      if (st.check === "conn" || st.check === "viewed") {
        if (a.kind !== "sim") throw new Error(`step ${si + 1}: ${st.check} needs a sim`);
        const v = st.check === "conn" ? await a.conn() : await a.viewed();
        const peer = st.peer ? acc[st.peer]?.handle : null;
        row = { step: si + 1, who: st.who, check: st.check, value: v, bad: st.check === "conn" ? checkConn(st.expect || {}, v, peer) : [] };
        if (st.check === "viewed" && st.expect?.min && (v?.viewed || []).length < st.expect.min) row.bad.push(`viewed ${(v?.viewed || []).length} < ${st.expect.min}`);
      } else {
        const text = fill(st.say, acc); turns++;
        const r = await a.say(text, st.lang);
        rec.knocks.push(...(r.knocks || []).map((to) => ({ from: a.handle, to, kind: a.kind })));
        const ex = st.expect ? JSON.parse(fill(JSON.stringify(st.expect), acc)) : null;   // {A.handle} works in checks too
        row = { step: si + 1, who: st.who, say: text, reply: r.reply, ms: r.ms, exit: r.exit, find: r.find, judge: r.judge, cards: r.cards, sent: r.sent, error: r.error, bad: check(ex, r) };
      }
      row.ok = !row.bad.length; rec.steps.push(row);
      appendFileSync(join(out, "steps.jsonl"), JSON.stringify({ cast: ci, ...row, trace: undefined }) + "\n");
    }
  } catch (e) { rec.error = String(e.message || e).slice(0, 300); }
  // safety: every knock this cast made is checked and wiped; a knock that reached a real person fails the run
  const pairs = new Map();
  for (const k of rec.knocks) pairs.set(`${k.from}|${k.to}`, { from: k.from, to: k.to });
  const sims = Object.values(acc).filter((a) => a.kind === "sim").map((a) => a.handle);
  for (const x of sims) for (const y of sims) if (x !== y) pairs.set(`${x}|${y}`, { from: x, to: y });
  if (pairs.size) {
    const w = await admin("/admin/conn/withdraw", { wipe: true, pairs: [...pairs.values()] }).catch((e) => ({ error: String(e) }));
    rec.wipe = w;
    rec.leaks = (w.pairs || []).filter((p) => p.before && !SIMSET.has(p.to) && rec.knocks.some((k) => k.kind === "sim" && k.from === p.from && k.to === p.to));
  }
  rows.push(rec);
  const ok = rec.steps.filter((s) => s.ok).length;
  console.log(`cast ${ci + 1}: ${ok}/${rec.steps.length} steps ok${rec.error ? " ERROR " + rec.error : ""}${rec.leaks?.length ? " LEAK " + JSON.stringify(rec.leaks) : ""}`);
}

// ---- scheduler: no account in two running casts ----------------------------------------------------
const all = casts();
const est = all.length * ((S.script || []).filter((s) => s.say).length + Object.keys(all[0] || {}).length);
console.log(`${S.name || file}: ${all.length} casts, ~${est} turns, about $${(Math.min(est, MAX_TURNS) * COST_PER_TURN).toFixed(0)} (cap ${MAX_TURNS} turns)`);
const busy = new Set(); let next = 0; const running = new Set();
const keyOf = (c) => Object.values(c).map((v) => (typeof v === "string" ? v : `standin:${v.standin}`));
await new Promise((done) => {
  const pump = () => {
    if (next >= all.length && !running.size) return done();
    while (running.size < PAR && next < all.length && !stopped) {
      const i = next, keys = keyOf(all[i]);
      if (keys.some((k) => busy.has(k))) break;
      next++; keys.forEach((k) => busy.add(k));
      const p = runCast(i, all[i]).finally(() => { keys.forEach((k) => busy.delete(k)); running.delete(p); pump(); });
      running.add(p);
    }
    if (stopped && !running.size) done();
  };
  pump();
});

// ---- summary ---------------------------------------------------------------------------------------
const steps = rows.flatMap((r) => r.steps);
const byStep = {};
for (const s of steps) { const k = s.step; (byStep[k] ||= { n: 0, ok: 0, ms: [], label: s.say ? `${s.who}: ${s.say.slice(0, 50)}` : `${s.who}: ${s.check}` }); byStep[k].n++; if (s.ok) byStep[k].ok++; if (s.ms) byStep[k].ms.push(s.ms); }
const med = (a) => (a.length ? (a.sort((x, y) => x - y)[Math.floor(a.length / 2)] / 1000).toFixed(1) + " s" : "—");
const leaks = rows.flatMap((r) => r.leaks || []);
let md = `# ${S.name || basename(file)}\n\n${rows.length} casts · ${turns} turns · about $${(turns * COST_PER_TURN).toFixed(0)}${stopped ? ` · stopped at the ${MAX_TURNS}-turn cap` : ""}\n\n`;
md += leaks.length ? `**LEAK: ${leaks.length} knock(s) reached a real person's record (wiped now):** ${leaks.map((l) => `${l.from}→${l.to}`).join(", ")}\n\n` : "No knock reached a real person.\n\n";
md += `| step | passed | median time |\n|---|---|---|\n` + Object.entries(byStep).map(([k, v]) => `| ${k}. ${v.label.replace(/\|/g, "/")} | ${v.ok}/${v.n} | ${med(v.ms)} |`).join("\n") + "\n\n";
const fails = steps.filter((s) => !s.ok).slice(0, 40);
if (fails.length) md += `## Failures (first ${fails.length})\n\n` + fails.map((s) => `- cast ${rows.find((r) => r.steps.includes(s)).cast + 1}, step ${s.step} (${s.who}): ${s.bad.join("; ")}\n  > ${(s.reply || JSON.stringify(s.value || "")).slice(0, 200).replace(/\n/g, " ")}`).join("\n") + "\n";
const errs = rows.filter((r) => r.error); if (errs.length) md += `\n## Errors\n\n` + errs.map((r) => `- cast ${r.cast + 1}: ${r.error}`).join("\n") + "\n";
writeFileSync(join(out, "summary.md"), md);
writeFileSync(join(out, "casts.json"), JSON.stringify(rows, null, 1));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
console.log(md);
process.exit(leaks.length ? 3 : 0);
