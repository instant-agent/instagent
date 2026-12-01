// OpenReview author profiles through the API (11-27), replacing the page-by-page round of or.mjs profiles / run.mjs.
// The signed-in ego lite browser makes the calls from an openreview.net page (plain HTTP to api2 gets a challenge,
// never worked around): the venue's papers with their author profile ids (1,000 per call), then profiles 100 per call.
// Measured 11-27: 7,896 main-track papers in 8 calls / 20 s; 100 profiles in 0.4 s. /notes answers under "180;w=60";
// /profiles under "100;w=3600" (100 calls an hour, the window opens at the first call: the first run drew a 429 at
// call ~100), so each call carries BATCH ids and the run waits for the window when the header says 3 or fewer are left.
// The link fields are the page's Personal Links (same values on the 9 profiles compared); e-mail addresses are masked.
//
// Writes openreview/api_papers.json (forum → author profile ids) and appends openreview/profiles.jsonl in the page
// round's record shape {id, name, headline, emails, links: [[label, url]], pid}, so hp_read.py and qi_enrich.py read it
// as before. Resumable: profiles already in profiles.jsonl are skipped. Stops at the first non-200 answer.
//
// Needs openreview/forum_pid.json (forum id → our paper id, from the D1 paper table).
// Run: ego-browser nodejs < qi/api_profiles.mjs        (ROOT below is this checkout: the script does not run in the cwd)
const fs = await import("node:fs");
const ROOT = "/Users/7sx/work/Intercontext-enrich/relink-relay/pool/";
const OR = ROOT + "openreview/";
const VENUES = ["NeurIPS.cc/2026/Conference", "NeurIPS.cc/2026/Evaluations_and_Datasets_Track"];
const API = "https://api2.openreview.net";
const log = (o) => console.log(JSON.stringify({ t: new Date().toISOString().slice(0, 19), ...o }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SPACE = "openreview api profiles";      // its own tab: api_pdf.mjs runs in "openreview api" at the same time
let BATCH = 300;
const ex = (await listTaskSpaces()).find((s) => s.name === SPACE);
const task = ex ? await taskSpace(ex.id) : await taskSpace(SPACE);
const page = (await task.pages())[0] ?? task.page("p1");
if (!/^https:\/\/openreview\.net\//.test(await page.url())) { await page.goto("https://openreview.net/", { timeout: 60000 }); await page.waitForLoadState(); }
await page.cdp("Network.enable");
// the route's own counter, from the response headers (CORS hides them from fetch; the CDP event has them)
const windowLeft = async () => {
  let w = null;
  for (const e of await page.events()) {
    const h = e.method === "Network.responseReceived" && /\/profiles\?/.test(e.params?.response?.url || "") ? e.params.response.headers : null;
    if (h && h["ratelimit-remaining"] !== undefined) w = { left: Number(h["ratelimit-remaining"]), reset: Number(h["ratelimit-reset"]) };
  }
  return w;
};

// one GET from the page; the body is reduced inside the page so only what is kept crosses over
const get = (path, pick) => page.evaluate(async ({ url, pick }) => {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const x = await fetch(url, { credentials: "include", signal: ctl.signal });
    if (x.status !== 200) { let e = null; try { e = await x.json(); } catch { /* not json */ } return { status: x.status, err: e && (e.name || e.message) }; }
    const j = await x.json();
    if (pick === "notes") return { status: 200, rows: (j.notes || []).map((n) => ({ id: n.id, venue: n.content?.venue?.value || "", a: n.content?.authorids?.value || [] })) };
    const lab = [["homepage", "Homepage"], ["gscholar", "Google Scholar"], ["dblp", "DBLP"], ["orcid", "ORCID"], ["linkedin", "LinkedIn"], ["semanticScholar", "Semantic Scholar"], ["aclanthology", "ACL Anthology"], ["wikipedia", "Wikipedia"]];
    return { status: 200, rows: (j.profiles || []).map((p) => {
      const c = p.content || {};
      const nm = (c.names || []).find((n) => n.preferred) || (c.names || [])[0] || {};
      const h = (c.history || [])[0];
      return { id: p.id, users: (c.names || []).map((n) => n.username).filter(Boolean), name: nm.fullname || [nm.first, nm.middle, nm.last].filter(Boolean).join(" ") || null,
        headline: h ? [h.position, h.institution?.name].filter(Boolean).join(", ") || null : null,
        emails: (c.emails || []).join("\n") || null,
        links: lab.filter(([k]) => typeof c[k] === "string" && /^https?:/.test(c[k])).map(([k, l]) => [l, c[k]]) };
    }) };
  } catch (e) { return { status: 0, err: String(e).slice(0, 120) }; } finally { clearTimeout(timer); }
}, { url: API + path, pick });

// 1. the papers of both tracks
const papers = [];
for (const v of VENUES) {
  let after = null;
  for (;;) {
    const r = await get(`/notes?content.venueid=${encodeURIComponent(v)}&limit=1000&sort=id${after ? `&after=${after}` : ""}`, "notes");
    if (r.status !== 200) { log({ stop: `notes HTTP ${r.status}`, err: r.err, venue: v }); process.exit(3); }
    papers.push(...r.rows);
    if (r.rows.length < 1000) break;
    after = r.rows[r.rows.length - 1].id;
    await sleep(1500);
  }
  log({ venue: v, papers_so_far: papers.length });
}
fs.writeFileSync(OR + "api_papers.json", JSON.stringify(papers));

// 2. each profile once, tagged with our id of the first paper it is on
const fp = JSON.parse(fs.readFileSync(OR + "forum_pid.json", "utf8"));
const pidOf = new Map();
for (const p of papers) for (const a of p.a) if (a.startsWith("~") && !pidOf.has(a)) pidOf.set(a, fp[p.id] ?? null);
const PJ = OR + "profiles.jsonl";
const seen = new Set();
if (fs.existsSync(PJ)) for (const l of fs.readFileSync(PJ, "utf8").split("\n")) if (l) seen.add(JSON.parse(l).id);
// a paper may list an author under an older username: the API answers with the profile's current id, so the asked id
// never shows up in profiles.jsonl. openreview/profile_alias.json keeps asked id → profile id for those.
const AL = OR + "profile_alias.json";
const alias = fs.existsSync(AL) ? JSON.parse(fs.readFileSync(AL, "utf8")) : {};
const todo = [...pidOf.keys()].filter((id) => !seen.has(id) && !alias[id]);
log({ papers: papers.length, profile_ids: pidOf.size, already: seen.size, todo: todo.length, without_pid: [...pidOf.values()].filter((x) => x === null).length });

let got = 0, missing = 0, i = 0;
while (i < todo.length) {
  const batch = todo.slice(i, i + BATCH);
  await page.events();
  let r = await get(`/profiles?ids=${encodeURIComponent(batch.join(","))}`, "profiles");
  if (r.status === 0) { await sleep(5000); r = await get(`/profiles?ids=${encodeURIComponent(batch.join(","))}`, "profiles"); }
  // too long an address for the server: smaller calls from here on
  if ([400, 413, 414, 431].includes(r.status) && BATCH > 100) { BATCH = Math.max(100, Math.floor(BATCH / 2)); log({ batch_now: BATCH, after: `HTTP ${r.status}` }); continue; }
  if (r.status !== 200) { log({ stop: `profiles HTTP ${r.status}`, err: r.err, done: got }); process.exit(3); }
  const asked = new Set(batch);
  for (const p of r.rows) if (!asked.has(p.id)) { const was = p.users.find((u) => asked.has(u)); if (was) alias[was] = p.id; }
  const pidFor = (p) => pidOf.get(p.id) ?? pidOf.get(p.users.find((u) => pidOf.has(u))) ?? null;
  const out = r.rows.filter((p) => !seen.has(p.id)).map((p) => { seen.add(p.id); const { users, ...rec } = p; return JSON.stringify({ ...rec, pid: pidFor(p), src: "api" }); });
  if (out.length) fs.appendFileSync(PJ, out.join("\n") + "\n");
  got += out.length; missing += batch.length - r.rows.length;
  i += batch.length;
  const w = await windowLeft();
  log({ profiles: got, of: todo.length, batch: batch.length, returned: r.rows.length, left_in_window: w?.left });
  if (w && w.left <= 3) { log({ wait_for_window_s: w.reset + 10 }); await sleep((w.reset + 10) * 1000); }
  else await sleep(3000);
}
fs.writeFileSync(AL, JSON.stringify(alias));
// records written before the alias was known have no paper id: fill it from the asked id
const back = new Map(Object.entries(alias).map(([was, id]) => [id, was]));
let fixed = 0;
const lines = fs.readFileSync(PJ, "utf8").split("\n").filter(Boolean).map((l) => {
  const r = JSON.parse(l);
  if (r.pid == null && back.has(r.id) && pidOf.get(back.get(r.id)) != null) { r.pid = pidOf.get(back.get(r.id)); fixed++; return JSON.stringify(r); }
  return l;
});
fs.writeFileSync(PJ + ".tmp", lines.join("\n") + "\n"); fs.renameSync(PJ + ".tmp", PJ);
log({ aliases: Object.keys(alias).length, paper_id_filled: fixed });
log({ finished: true, profiles_added: got, not_returned: missing, total_in_file: seen.size });
