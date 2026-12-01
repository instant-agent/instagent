#!/usr/bin/env node
// The staging simulator ("dreaming") from the command line: test accounts, their links, their mode, a walk of the
// 5-minute opening for one account or many at once, and a prebuilt account played by hand.
//
//   node tests/staging-eval/dream.mjs check [--all] [--has 242 243]    is staging the newest work? links and walk ask this first
//                                                                      (--has: are these pull requests live? exit 0 only then)
//                                                                      and refuse while main's head is not released (--anyway)
//   node tests/staging-eval/dream.mjs sims --from 9001 --to 9010      build test accounts qa-sim-9001 … in neurips-2026
//   node tests/staging-eval/dream.mjs links <who…> [--still]          the link each person opens (simulation mode unless --still)
//   node tests/staging-eval/dream.mjs status|on|off|reset <who…>      their mode; into it; out of it; the simulated layer taken away
//   node tests/staging-eval/dream.mjs skip <who> [--min 180 | --day 1 --at 12:00]   their clock moved on
//   node tests/staging-eval/dream.mjs walk <who…> [--passive] [--parallel 3] [--out dir] [--max-usd 10]
//   node tests/staging-eval/dream.mjs play <bot>                       what a prebuilt account has with people in simulation mode
//   node tests/staging-eval/dream.mjs play <bot> knock|say <to> "<text>" | accept|decline <to> | hold | release
//
// <who…>: handles, and ranges of test accounts: qa-sim-9001..9010. Test accounts are qa-sim-9000 … 9999 here (the
// sim-lab pool of create-sims.mjs keeps the low numbers); the prefix makes them quiet toward real people (QUIET_PREFIX).
// Keys: STAGING_OPS_KEY, TESTENV_CODE, NR_INVITE_KEY from the environment, else from ~/.config/relink and
// ~/.config/instagent on the machine that has them. Nothing is printed of them but the links they sign.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";

const keyFile = { STAGING_OPS_KEY: ".config/relink/ops_key_staging", TESTENV_CODE: ".config/relink/testenv_code", NR_INVITE_KEY: ".config/instagent/neurip_invite_key" };
for (const [k, f] of Object.entries(keyFile)) if (!process.env[k]) { try { process.env[k] = readFileSync(`${homedir()}/${f}`, "utf8").trim(); } catch { /* asked for when used */ } }
const { RELAY, rfetch, simCode, Sim } = await import("./lib.mjs");

const NODE = "neurips-2026", COST_EACH = 0.6;   // model spend of one opening with an active person, measured 11-28: $0.42–0.52
const argv = process.argv.slice(2), cmd = argv[0];
const flag = (k) => argv.includes(k), opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const OPTS = new Set(["--from", "--to", "--parallel", "--out", "--max-usd", "--min", "--day", "--at"]);
const words = argv.slice(1).filter((a, i, all) => !a.startsWith("--") && !OPTS.has(all[i - 1]));
const pad = (n) => String(n).padStart(4, "0");
const people = (list) => list.flatMap((w) => {
  const m = w.match(/^qa-sim-(\d{4})\.\.(\d{4})$/);
  return m ? Array.from({ length: Math.max(0, +m[2] - +m[1] + 1) }, (_, i) => `qa-sim-${pad(+m[1] + i)}`) : [w.toLowerCase()];
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ops = async (path, body, method) => {
  const r = await rfetch(RELAY + path, { method: method || (body === undefined ? "GET" : "POST"), headers: { "content-type": "application/json", "x-relay-key": process.env.STAGING_OPS_KEY, "User-Agent": "staging-eval" }, ...body === undefined ? {} : { body: JSON.stringify(body) } });
  const t = await r.text(); try { return { http: r.status, ...JSON.parse(t || "{}") }; } catch { return { http: r.status, raw: t.slice(0, 200) }; }
};
const linkOf = (h, sim) => {
  const q = sim ? "?m=sim" : "";
  if (h.startsWith("qa-sim-")) return { link: `https://www.neu.rip/t/${process.env.TESTENV_CODE}${q}`, code: simCode(h) };
  const who = `h${h}`, sig = createHmac("sha256", process.env.NR_INVITE_KEY).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url");
  return { link: `https://${h}.neu.rip/t/${who}.${sig}${q}` };
};

// ---- test accounts: invented people, built unlisted in the event (nobody finds them, they are people and never bots a director moves)
const TOPICS = ["agent memory", "reinforcement learning for robots", "AI safety and alignment", "multimodal models", "retrieval and search agents", "LLM evaluation and benchmarks",
  "efficient inference", "graph learning", "AI for science", "coding agents", "world models", "speech and audio", "privacy and federated learning", "causal inference", "human-AI interaction", "optimization theory"];
const STAGES = ["PhD student", "postdoc", "research scientist in industry", "assistant professor", "master's student", "engineering lead at a startup"];
const CITIES = ["Sydney", "Sydney", "Atlanta", "Paris"], HOBBIES = ["hiking", "rock climbing", "table tennis", "photography", "running", "board games", "cooking", "chess", "cycling", "music"];
const SEEK = ["collaborators", "an internship", "a postdoc position", "people to hire", "feedback on a paper", "friends to explore the city with"];
async function buildSims() {
  const from = +opt("--from", 9001), to = +opt("--to", from);
  if (!(from >= 9000 && to <= 9999 && to >= from && to - from < 100)) throw new Error("test accounts here are qa-sim-9000 … 9999, at most 100 a run");
  for (let n = from; n <= to; n++) {
    const h = `qa-sim-${pad(n)}`, name = `Sim ${pad(n)}`, t = TOPICS[n % TOPICS.length], stage = STAGES[(n * 7) % STAGES.length], city = CITIES[(n * 3) % CITIES.length];
    const text = `${name} is an invented test persona on the staging network (not a real person). ${name} is a ${stage} working on ${t}, attending NeurIPS 2026 in ${city}. ` +
      `${name} is looking for ${SEEK[(n * 11) % SEEK.length]}, and outside work enjoys ${HOBBIES[(n * 5) % HOBBIES.length]}.`;
    const a = await ops(`/admin/agent/${h}?node=${NODE}&listed=0`, { handle: h, name, affiliation: "Sim lab (invented)", city, focus: `${t} (${stage})`, sources: [{ label: "Test persona (invented, staging only)", url: "", id: "S1", role: "self", text }] }, "PUT");
    const g = await ops(`/admin/grant/${h}`, { preset: "standard" }, "PUT"), code = simCode(h);
    const c = await ops(`/admin/code/${code}`, { node: NODE, handle: h }, "PUT");
    const w = await ops(`/admin/wanted/${code}`, { name, org: "Sim lab (invented)", talk: "staging only", photo: "", zh: false, handle: h }, "PUT");
    console.log(h, "|", t, "|", stage, "|", city, "| agent", a.http, "grant", g.http, "code", c.http, "wanted", w.http, a.http >= 400 ? JSON.stringify(a).slice(0, 160) : "");
    await sleep(1500);
  }
}

// ---- one person's session on their page, and what the page itself calls
async function openAs(h) { return new Sim(h, NODE).open({ reset: false }); }
const page = async (s, path, body) => {
  const r = await s.b.go(s.origin + path, { method: body === undefined ? "GET" : "POST", headers: s.headers({ Accept: "application/json" }), ...body === undefined ? {} : { body: JSON.stringify(body) } });
  const t = await r.text(); try { return { http: r.status, ...JSON.parse(t || "{}") }; } catch { return { http: r.status, raw: t.slice(0, 200) }; }
};

// The opening walked as one person. Active (the default): every request to meet is accepted, every invitation taken,
// one line said to the first person connected, all by the page's own calls, so the person's side costs no model.
async function walkOne(h, active, log) {
  const ev = (kind, o = {}) => { const e = { t: Math.round((Date.now() - t0) / 1000), h, kind, ...o }; log.push(e); console.log(String(e.t).padStart(4), h, kind, JSON.stringify(o).slice(0, 150)); };
  let t0 = Date.now();
  const s = await openAs(h);
  await ops(`/admin/sim/${h}`, { reset: true });
  const on = await page(s, "/api/sim", { mode: "sim" }); t0 = Date.now();
  ev("start", { http: on.http, mode: on.mode, label: on.label, error: on.error });
  if (on.mode !== "sim") return { h, error: on.error || `mode ${on.mode}` };
  const did = new Set(); let said = false, last = null;
  for (;;) {
    await sleep(10000);
    const st = await page(s, "/api/sim"), c = await page(s, "/api/conn");
    // what the page itself would show in the chat now (its own poll): the words and the people drawn as cards, kept whole.
    // A walk that only counts requests and connections says nothing of what the person saw (11-29: the first walks passed
    // while the chat showed a request three times over and another event's picture)
    const hd = await page(s, "/api/held", {});
    if (hd.text || hd.people?.length) { const e = { t: Math.round((Date.now() - t0) / 1000), h, kind: "shown", label: st.label, text: hd.text || "", people: (hd.people || []).map((x) => ({ handle: x.person?.handle, name: x.person?.name, state: x.state, dir: x.dir, note: x.note || "" })) }; log.push(e); console.log(String(e.t).padStart(4), h, "shown", JSON.stringify(e.text).slice(0, 110), e.people.length ? `+${e.people.length} card(s)` : ""); }
    if (st.label !== last) ev("clock", { label: st.label, opening: st.opening }), last = st.label;
    for (const it of c.items || []) {
      // the other side by its full handle: the pair's id names both ("a|b"); the card shows a shortened one
      const who = (!it.kind && String(it.id || "").split("|").find((x) => x && x !== h)) || it.person?.handle || it.other || "";
      if (!it.kind && it.dir === "in" && it.state === "wait" && !did.has(it.id)) {
        did.add(it.id); ev("asked", { by: who, note: String(it.note || "").slice(0, 80) });
        if (active) { const r = await page(s, "/api/conn/act", { act: "accept", id: it.id }); ev("accept", { who, http: r.http, error: r.error }); }
      }
      if (!it.kind && it.state === "open" && active && !said && who && !who.startsWith("qa-sim-") && did.has(it.id)) {
        // as the page sends it: by the name the relay gave it for this person (person.handle, shortened for most prebuilt
        // accounts), not the id. 11-29: the walk sent by the id, which worked, while every message from the real page
        // was refused ("not connected yet"); a refusal here fails the walk
        said = true; const as = it.person?.handle || who;
        const r = await page(s, "/api/conn/act", { act: "say", handle: as, text: "Good to be connected. What are you most looking forward to this week?" }); ev("say", { to: who, as, http: r.http, sent: r.kind || "", error: r.error, line: r.line });
      }
      if (it.kind === "gather" && !did.has(it.id)) {
        did.add(it.id); const gid = it.g?.id || String(it.id).replace(/^g:/, ""); ev("invited", { title: it.g?.title || it.title, state: it.state });
        if (active && it.state !== "open") { const r = await page(s, "/api/conn/act", { gid, act: "go" }); ev("go", { http: r.http, kind: r.kind, error: r.error }); }
      }
    }
    if (st.opening?.follow && Date.now() - t0 > 320e3 || Date.now() - t0 > 420e3) break;
  }
  await sleep(20000);
  const fin = await ops(`/admin/sim/${h}`), c = await page(s, "/api/conn"), d = fin.director || {};
  const items = c.items || [];
  const shown = log.filter((e) => e.h === h && e.kind === "shown");
  const unsent = log.filter((e) => e.h === h && e.kind === "say" && (e.error || !e.sent)).map((e) => `a message to ${e.as} was not sent: ${e.error || e.http}${e.line ? ` ("${e.line}")` : ""}`);
  return { h, shown, odd: [...shown.flatMap((e) => oddIn(e)), ...unsent], label: fin.label, done: `${d.done}/${d.of}`, spend: d.spend, coverage: d.coverage, known: (d.known || []).length,
    asked: log.filter((e) => e.h === h && e.kind === "asked").length, connected: items.filter((x) => !x.kind && x.state === "open").length,
    gatherings: items.filter((x) => x.kind === "gather").length, errors: (d.timeline || []).filter((x) => x.error).map((x) => `${x.beat} ${x.mech}: ${x.error}`), timeline: d.timeline || [] };
}
// What must not reach a NeurIPS person's chat, whatever the step: another event's content, a picture pushed as a chat-app
// attachment, the same person told twice in one message (as words and as a card), a row repeating its heading.
function oddIn(e) {
  const t = e.text || "", out = [];
  if (/AIE|aie\.and\.bot|AI Engineer|Shanghai|上海/.test(t)) out.push("names another event (AIE Shanghai)");
  if (/\[\[img:|https?:\/\/\S+\.(?:jpg|png)/.test(t)) out.push("a picture link in the words");
  if ((t.match(/Someone would like to meet you:|有人想认识你：/g) || []).length > 1) out.push("the request line repeated");
  const told = e.people.filter((x) => x.name && t.includes(x.name)).length;
  if (told && e.people.length) out.push(`${told} person(s) both in the words and as a card`);
  return out.map((x) => `${e.label || ""} ${x}`.trim());
}
async function walk() {
  const hs = people(words), active = !flag("--passive"), par = Math.max(1, Math.min(6, +opt("--parallel", 3))), cap = +opt("--max-usd", 10);
  if (!hs.length) throw new Error("who walks? handles or qa-sim-9001..9005");
  const est = hs.length * COST_EACH;
  console.log(`${hs.length} people, ${active ? "active" : "passive"}, ${par} at a time: about $${est.toFixed(2)} of model spend and ${Math.ceil(hs.length / par) * 7} minutes`);
  if (est > cap) throw new Error(`over --max-usd ${cap}: fewer people, or raise it (the relay stops at $30 a day by itself)`);
  const out = opt("--out", `dream-walk-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}`); mkdirSync(out, { recursive: true });
  const log = [], res = [], queue = [...hs];
  await Promise.all(Array.from({ length: par }, async () => { for (let h; (h = queue.shift());) res.push(await walkOne(h, active, log).catch((e) => ({ h, error: String(e?.message || e).slice(0, 200) }))); }));
  res.sort((a, b) => a.h.localeCompare(b.h));
  writeFileSync(`${out}/events.json`, JSON.stringify(log, null, 1)); writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 1));
  const esc = (x) => String(x ?? "").replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
  const seen = (r) => `<h2>${esc(r.h)}: what the chat showed (${(r.shown || []).length} message(s))</h2>${(r.odd || []).length ? `<p class="odd">${r.odd.map(esc).join("<br>")}</p>` : ""}${(r.shown || []).map((e) => `<div class="m"><small>${esc(e.label)} · ${e.t}s</small>${e.text ? `<pre>${esc(e.text)}</pre>` : ""}${e.people.map((x) => `<div class="c"><b>${esc(x.name)}</b> @${esc(x.handle)} · ${esc(x.dir)} ${esc(x.state)}${x.note ? `<br>“${esc(x.note)}”` : ""}</div>`).join("")}</div>`).join("")}`;
  const row = (r) => `<tr><td>${esc(r.h)}</td><td>${esc(r.error ? "failed: " + r.error : r.done)}</td><td>${esc(r.label)}</td><td>${esc(r.asked)}</td><td>${esc(r.connected)}</td><td>${esc(r.gatherings)}</td><td>${esc(r.spend)}</td><td>${esc(Object.entries(r.coverage || {}).filter(([, v]) => v !== "exercised").map(([k, v]) => `${k}: ${v}`).join("; "))}</td><td>${esc((r.errors || []).join(" | "))}</td><td>${esc((r.odd || []).join(" | "))}</td></tr>`;
  writeFileSync(`${out}/report.html`, `<!doctype html><meta charset="utf-8"><title>Simulator walk</title><style>body{font:14px/1.5 -apple-system,sans-serif;margin:32px;color-scheme:light dark}table{border-collapse:collapse}td,th{border-bottom:1px solid #8884;padding:6px 10px;text-align:left;vertical-align:top}.m{border:1px solid #8884;border-radius:10px;padding:10px 14px;margin:10px 0;max-width:820px}.m pre{white-space:pre-wrap;font:inherit;margin:4px 0}.m small{opacity:.6}.c{border:1px solid #8886;border-radius:8px;padding:8px 10px;margin-top:6px}.odd{color:#c0392b;font-weight:600}</style>
<h1>Simulator walk · ${esc(new Date().toISOString().slice(0, 16))} · ${hs.length} people · ${active ? "active" : "passive"}</h1>
<p>Model spend the directors counted: $${res.reduce((s, r) => s + (+r.spend || 0), 0).toFixed(2)}</p>
<table><tr><th>person</th><th>opening</th><th>clock</th><th>asked by</th><th>connected</th><th>gatherings</th><th>spend $</th><th>not exercised</th><th>errors</th><th>odd in what was shown</th></tr>${res.map(row).join("")}</table>${res.map(seen).join("")}`);
  console.table(res.map((r) => ({ person: r.h, opening: r.error ? "failed" : r.done, asked: r.asked, connected: r.connected, gatherings: r.gatherings, spend: r.spend, errors: (r.errors || []).length, shown: (r.shown || []).length, odd: (r.odd || []).length })));
  for (const r of res) for (const x of r.odd || []) console.log(`odd  ${r.h}  ${x}`);
  console.log(`report: ${out}/report.html`);
  if (res.some((r) => r.error || (r.odd || []).length)) process.exitCode = 1;
}

// Is what a tester will see the newest work? Staging (relay and pages) is whatever main's last release put there, so two
// things can make it old: main's head not released yet, and finished work still on branches (11-28: ten page branches had
// no pull request, and testers were handed links to pages many hours behind the previews). Both are listed; nothing is
// decided here about what a branch is worth.
const sh = (bin, args) => { try { return execFileSync(bin, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 }).trim(); } catch { return null; } };
const SHOWN = /^(relink-onepager\/neurips-site\/|relink-relay\/live\/)/;   // what a person on neu.rip staging sees or talks to
function check({ quiet } = {}) {
  sh("git", ["fetch", "-q", "--prune", "origin"]);
  const head = sh("git", ["rev-parse", "origin/main"]);
  if (!head) { console.error("check: no origin/main here (not a clone of the repository?)"); return { ok: false }; }
  // What staging runs is the commit of the last run whose deploy job itself succeeded. A run can end "success" with its
  // deploy skipped (a newer commit on main took its place), so the run's own conclusion says nothing (11-29: three
  // such runs "contained" a fix that was not live, and a recheck in the browser failed for that reason alone)
  const runs = JSON.parse(sh("gh", ["run", "list", "--workflow", "cloudflare.yml", "--branch", "main", "--limit", "20", "--json", "status,conclusion,headSha,updatedAt,databaseId"]) || "[]");
  let run = null;
  for (const r of runs.filter((x) => x.status === "completed" && x.conclusion === "success")) {
    const jobs = JSON.parse(sh("gh", ["run", "view", String(r.databaseId), "--json", "jobs"]) || "{}").jobs || [];
    if (jobs.some((j) => j.name === "deploy" && j.conclusion === "success")) { run = r; break; }
  }
  const live = run?.headSha || "", age = run ? Math.round((Date.now() - new Date(run.updatedAt)) / 60000) : null;
  const released = !!live && live === head;
  // merged, not live: the pull requests merged into main after the commit staging runs
  const behind = live && !released ? (sh("git", ["log", "--merges", "--format=%s", `${live}..origin/main`]) || "").split("\n").filter(Boolean).map((t) => (t.match(/#(\d+)/) || [])[1]).filter(Boolean) : [];
  const prs = JSON.parse(sh("gh", ["pr", "list", "--state", "open", "--limit", "100", "--json", "number,title,headRefName,files"]) || "[]");
  const prOf = new Map(prs.map((x) => [x.headRefName, x]));
  const since = Date.now() - 72 * 3600e3, waiting = [];
  for (const line of (sh("git", ["for-each-ref", "--format=%(refname:short) %(committerdate:unix)", "refs/remotes/origin"]) || "").split("\n")) {
    const [ref, at] = line.split(" "), name = ref?.replace(/^origin\//, "");
    if (!name || name === "main" || name === "HEAD" || +at * 1000 < since) continue;
    if (sh("git", ["merge-base", "--is-ancestor", ref, "origin/main"]) !== null) continue;            // already in main
    if (!(sh("git", ["cherry", "origin/main", ref]) || "").split("\n").some((l) => l.startsWith("+"))) continue;   // every commit's change is in main
    const files = (sh("git", ["diff", "--name-only", `origin/main...${ref}`]) || "").split("\n").filter((f) => SHOWN.test(f));
    if (files.length) waiting.push({ name, at: new Date(+at * 1000).toISOString().slice(0, 16) + "Z", files: files.length, pr: prOf.get(name)?.number || null });
  }
  waiting.sort((a, b) => (a.at < b.at ? 1 : -1));
  // Main takes a merge every few minutes on a busy day, so "staging is main's head" is almost never true for long
  // (11-29: a walk waited for it for hours and never ran). What matters is that releases are flowing: staging is
  // behind only by merges of the last 20 minutes. Older than that and not deployed, a release is stuck.
  const oldest = live && !released ? Math.min(...(sh("git", ["log", "--first-parent", "--format=%ct", `${live}..origin/main`]) || "").split("\n").filter(Boolean).map(Number)) * 1000 : 0;
  const stuck = !live || (!released && Date.now() - oldest > 20 * 60000);
  const ok = !stuck;
  if (!quiet || !ok || waiting.length) {
    console.error(!live ? `staging  no deployed release found among the last 20 runs; main is ${head.slice(0, 8)}`
      : released ? `staging  ${live.slice(0, 8)} = main, deployed ${age} min ago${age < 5 ? " (running chats may still be the old code for a few minutes)" : ""}`
      : `staging  ${live.slice(0, 8)}, deployed ${age} min ago; main is ${head.slice(0, 8)}: merged but NOT live yet: ${behind.length ? behind.map((n) => "#" + n).join(" ") : "newer commits"}${stuck ? " — waiting more than 20 min: a release is STUCK" : " (releases are flowing)"}`);
    console.error(waiting.length ? `not on staging: ${waiting.length} branch(es) of the last 3 days that change the pages or the relay` : "not on staging: nothing (no branch of the last 3 days changes the pages or the relay)");
    // with a pull request: on their way; without one: nobody was asked to release them (--all lists them)
    const bare = waiting.filter((w) => !w.pr);
    for (const w of waiting.filter((w) => w.pr || flag("--all"))) console.error(`  ${w.name.padEnd(40)} ${w.at}  ${String(w.files).padStart(2)} file(s)  ${w.pr ? "PR #" + w.pr : "no pull request"}`);
    if (bare.length && !flag("--all")) console.error(`  and ${bare.length} with no pull request (check --all lists them)`);
  }
  return { ok, head, live, released, age, waiting, behind };
}

const show = (h, r) => console.log(h.padEnd(26), r.http === 200 ? `${r.mode}${r.label ? "  " + r.label : ""}${r.director ? `  opening ${r.director.done}/${r.director.of}${r.director.follow ? " (follow)" : ""}  $${r.director.spend}` : ""}` : `${r.http} ${r.error || r.raw || ""}`);
if (cmd === "check") {
  const c = check(), i = argv.indexOf("--has"), want = i >= 0 ? argv.slice(i + 1).filter((x) => /^\d+$/.test(x)) : [];
  if (want.length) {
    // live = merged, and its merge commit is in the commit staging runs
    const state = want.map((n) => { const m = JSON.parse(sh("gh", ["pr", "view", n, "--json", "state,mergeCommit"]) || "{}"), sha = m.mergeCommit?.oid; return { n, live: m.state === "MERGED" && !!sha && !!c.live && sh("git", ["merge-base", "--is-ancestor", sha, c.live]) !== null, state: m.state || "?" }; });
    for (const x of state) console.error(`  #${x.n}  ${x.live ? "live" : x.state === "MERGED" ? "merged, not live yet" : x.state.toLowerCase()}`);
    process.exitCode = state.every((x) => x.live) && c.age >= 5 ? 0 : 1;
  } else process.exitCode = c.ok && !c.waiting.length ? 0 : 1;
}
else if (cmd === "sims") await buildSims();
else if (cmd === "links") {
  // a link is handed to someone who will judge the product by what they see: not while staging is behind main
  if (!check({ quiet: true }).ok && !flag("--anyway")) throw new Error("staging is not main's head yet (see above): links wait for the release, or pass --anyway");
  for (const h of people(words)) { const l = linkOf(h, !flag("--still")); console.log(`${h}\t${l.link}${l.code ? `\tthen send this in the chat: ${l.code}` : ""}`); }
}
else if (["status", "on", "off", "reset"].includes(cmd)) for (const h of people(words)) show(h, await ops(`/admin/sim/${h}`, { status: undefined, on: { mode: "sim" }, off: { mode: "still" }, reset: { reset: true } }[cmd]));
else if (cmd === "skip") show(words[0], await ops(`/admin/sim/${words[0]}`, opt("--day") != null ? { to: { day: +opt("--day"), at: opt("--at", "09:00") } } : { skip_min: +opt("--min", 180) }));
else if (cmd === "walk") { const c = check({ quiet: true }); if (!c.ok && !flag("--anyway")) throw new Error("staging is behind main and its release is stuck (see above); pass --anyway to walk on it"); if (c.age < 5) { console.error(`deployed ${c.age} min ago: waiting ${5 - c.age} min so running chats are on the new code`); await new Promise((r) => setTimeout(r, (5 - c.age) * 60000)); } await walk(); }
else if (cmd === "play") {
  const [bot, act, a, b] = words;
  if (!bot) throw new Error("play <bot> [knock|say <to> \"<text>\" | accept|decline <to> | hold | release]");
  const body = !act ? undefined : act === "knock" || act === "say" ? { act, to: a, text: b } : act === "accept" || act === "decline" ? { act, to: a } : { act };
  const r = await ops(`/admin/sim/play/${bot}`, body);
  if (r.http !== 200) console.log(r.http, r.error || r.raw);
  else { console.log(`${r.bot}  ${r.playing ? "played by hand (directors leave it alone)" : "on its own"}${r.did ? "  → " + r.did : ""}`); for (const w of r.with) { console.log(`  ${w.person} (${w.name})  ${w.dir} ${w.state}${w.note ? `  note: ${w.note.slice(0, 100)}` : ""}`); for (const l of w.lines) console.log(`      ${l.by === "me" ? "me  " : "them"}  ${l.text.slice(0, 200)}`); } }
} else console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 16).map((l) => l.slice(3)).join("\n"));
