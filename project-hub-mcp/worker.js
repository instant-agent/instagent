import { makeWatch } from "./watch.js";
import { handleA2A, listTasks, view as taskView, refusedList } from "./a2a.js";
// project-hub-mcp: one MCP server (Streamable HTTP, stateless JSON) that gives the
// project hub agent the key state of the Intercontext project:
//   GitHub (main, q/* release queue, CI, PRs) · Cloudflare (deploys, audit log)
//   production errors + alerts (Workers Observability, CF alert history, health)
//   collaboration (notes the agent can write, docs synced from the team's files)
// Everything except notes is read-only. Hand deployed (not in CI): ./deploy.sh

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const CF = "https://api.cloudflare.com/client/v4";
const GH = "https://api.github.com";
const HOUR = 3600_000;

const clampHours = (h, def, max) => Math.min(Math.max(Number(h) || def, 0.25), max);
const iso = (ms) => new Date(ms).toISOString();
const short = (s, n = 160) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

// ---------- upstream helpers ----------

// one retry when the connection itself fails (not on HTTP errors)
async function fetchRetry(url, init) {
  try { return await fetch(url, init); } catch { await new Promise((r) => setTimeout(r, 400)); return fetch(url, init); }
}

async function gh(env, path, init = {}) {
  if (!env.GH_TOKEN) throw new Error("GH_TOKEN not set yet (wrangler secret put GH_TOKEN --name project-hub-mcp)");
  const r = await fetchRetry(path.startsWith("http") ? path : GH + path, {
    ...init,
    headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "project-hub-mcp", "x-github-api-version": "2022-11-28", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status} ${path.split("?")[0]}: ${short(await r.text(), 200)}`);
  return r.json();
}

async function ghql(env, query, variables) {
  const d = await gh(env, "/graphql", { method: "POST", body: JSON.stringify({ query, variables }), headers: { "content-type": "application/json" } });
  if (d.errors?.length) throw new Error("GitHub GraphQL: " + short(d.errors.map((e) => e.message).join("; "), 300));
  return d.data;
}

async function cf(env, path, init = {}) {
  if (!env.CF_API_TOKEN) throw new Error("CF_API_TOKEN not set yet (wrangler secret put CF_API_TOKEN --name project-hub-mcp)");
  const r = await fetchRetry(CF + `/accounts/${env.CF_ACCOUNT_ID}` + path, {
    ...init,
    headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.success === false) throw new Error(`Cloudflare ${r.status} ${path.split("?")[0]}: ${short(JSON.stringify(d.errors || d), 200)}`);
  return d;
}

const [OWNER, REPO] = ["owner", "repo"];
const repoParts = (env) => { const [o, n] = String(env.GH_REPO).split("/"); return { [OWNER]: o, [REPO]: n }; };

// ---------- GitHub ----------

// with_body: the rest of the commit message after its first line. Most releases here are q/ branches that reach main
// without a PR, and what a change solved is written there (11-25, the user: "Yes, add them")
const bodyOf = (msg, max) => short(String(msg || "").split("\n").slice(1).join("\n").trim(), max);
async function githubCommits(env, { branch = "main", limit = 15, since_hours, with_body } = {}) {
  const q = new URLSearchParams({ sha: branch, per_page: String(Math.min(Number(limit) || 15, 50)) });
  if (since_hours) q.set("since", iso(Date.now() - clampHours(since_hours, 24, 24 * 30) * HOUR));
  const list = await gh(env, `/repos/${env.GH_REPO}/commits?${q}`);
  return {
    branch,
    commits: list.map((c) => ({
      sha: c.sha.slice(0, 7),
      date: c.commit.committer?.date,
      author: c.commit.author?.name,
      title: short(c.commit.message.split("\n")[0], 300),
      ...(with_body ? { body: bodyOf(c.commit.message, 1500) } : {}),
      url: c.html_url,
    })),
  };
}

// q/<topic> branches = the release queue. "unmerged" = commits on the branch that main does not have.
async function releaseQueue(env, { limit = 20, include_merged = false } = {}) {
  const titleOf = (c) => ({ sha: String(c.sha || "").slice(0, 7), title: short(String(c.commit?.message || "").split("\n")[0], 200) });
  const { owner, repo } = repoParts(env);
  const want = Math.min(Number(limit) || 20, 30);
  // all q/* refs (3 pages max), newest commit first
  let nodes = [], after = null, total = 0;
  for (let page = 0; page < 4; page++) {
    const data = await ghql(env, `query($o:String!,$r:String!,$a:String){repository(owner:$o,name:$r){
      refs(refPrefix:"refs/heads/q/",first:100,after:$a){ totalCount pageInfo{hasNextPage endCursor} nodes{
        name target{... on Commit{abbreviatedOid committedDate messageHeadline author{name}}}
      }}}}`, { o: owner, r: repo, a: after });
    const refs = data.repository.refs;
    total = refs.totalCount; nodes = nodes.concat(refs.nodes);
    if (!refs.pageInfo.hasNextPage) break;
    after = refs.pageInfo.endCursor;
  }
  nodes.sort((x, y) => (x.target?.committedDate < y.target?.committedDate ? 1 : -1));
  const refs = { totalCount: total, nodes: nodes.slice(0, Math.min(want + 10, 40)) };
  // newest q/* first; ask GitHub what each has that main lacks
  const rows = await Promise.all(refs.nodes.map(async (n) => {
    const row = {
      branch: "q/" + n.name,
      unmerged_commits: null, // commits on q/* not in main
      last_commit: n.target?.abbreviatedOid,
      date: n.target?.committedDate,
      author: n.target?.author?.name,
      title: short(n.target?.messageHeadline, 240),
    };
    try {
      // a branch is described by what it holds, not by its last commit alone: the titles of the commits main lacks
      // (the oldest 20); for one already in main the comparison is empty, so the last 5 on the branch stand in, when asked
      const c = await gh(env, `/repos/${env.GH_REPO}/compare/main...${encodeURIComponent("q/" + n.name)}?per_page=20`);
      row.unmerged_commits = c.ahead_by;
      row.main_ahead_by = c.behind_by;
      if (c.ahead_by > 0) row.commits = (c.commits || []).slice(0, 20).map(titleOf);
      else if (include_merged) row.last_commits = (await gh(env, `/repos/${env.GH_REPO}/commits?sha=${encodeURIComponent("q/" + n.name)}&per_page=5`).catch(() => [])).map(titleOf);
    } catch (e) { row.compare_error = short(e.message, 120); }
    return row;
  }));
  const waiting = rows.filter((r) => r.unmerged_commits !== 0);
  return {
    q_branches_total: refs.totalCount,
    waiting_for_release: waiting.slice(0, want),
    ...(include_merged ? { recently_merged: rows.filter((r) => r.unmerged_commits === 0).slice(0, want) } : {}),
    note: "q/<topic> branches are sessions' finished work waiting for the release queue; a push to main deploys production (staging first, same commit).",
  };
}

async function ciRuns(env, { limit = 8, branch, only_failed = false } = {}) {
  const q = new URLSearchParams({ per_page: String(Math.min(Number(limit) || 8, 30)) });
  if (branch) q.set("branch", branch);
  if (only_failed) q.set("status", "failure");
  const d = await gh(env, `/repos/${env.GH_REPO}/actions/runs?${q}`);
  const runs = d.workflow_runs.map((r) => ({
    id: r.id,
    workflow: r.name,
    branch: r.head_branch,
    commit: r.head_sha.slice(0, 7),
    title: short(r.display_title, 200),
    event: r.event,
    status: r.status,
    conclusion: r.conclusion,
    started: r.run_started_at,
    updated: r.updated_at,
    url: r.html_url,
  }));
  // for failed runs, which job/step failed
  await Promise.all(runs.filter((r) => r.conclusion === "failure").slice(0, 3).map(async (r) => {
    try {
      const j = await gh(env, `/repos/${env.GH_REPO}/actions/runs/${r.id}/jobs?per_page=30`);
      r.failed = j.jobs.filter((x) => x.conclusion === "failure").map((x) => ({
        job: x.name,
        steps: x.steps?.filter((s) => s.conclusion === "failure").map((s) => s.name),
      }));
    } catch (e) { r.failed = String(e.message); }
  }));
  return { runs };
}

async function pullRequests(env, { state = "open", limit = 15 } = {}) {
  const d = await gh(env, `/repos/${env.GH_REPO}/pulls?state=${state === "closed" ? "closed" : "open"}&per_page=${Math.min(Number(limit) || 15, 50)}&sort=updated&direction=desc`);
  return {
    pulls: d.map((p) => ({ number: p.number, title: short(p.title, 200), branch: p.head.ref, author: p.user?.login, draft: p.draft, updated: p.updated_at, merged_at: p.merged_at, body: short(p.body, 800), url: p.html_url })),
  };
}

// ---------- Cloudflare ----------

async function cfDeployments(env, { hours = 24, worker, limit = 20 } = {}) {
  const since = Date.now() - clampHours(hours, 24, 24 * 14) * HOUR;
  const scripts = (await cf(env, "/workers/scripts")).result || [];
  const changed = scripts
    .filter((s) => (worker ? s.id === worker : Date.parse(s.modified_on) >= since))
    .sort((a, b) => Date.parse(b.modified_on) - Date.parse(a.modified_on))
    .slice(0, Math.min(Number(limit) || 20, 40));
  const rows = await Promise.all(changed.map(async (s) => {
    const row = { worker: s.id, modified: s.modified_on, staging: /staging|-test$/.test(s.id) };
    try {
      const d = (await cf(env, `/workers/scripts/${s.id}/deployments`)).result?.deployments || [];
      row.deployments = d.filter((x) => worker || Date.parse(x.created_on) >= since).slice(0, 5).map((x) => ({
        at: x.created_on,
        source: x.source,
        message: short(x.annotations?.["workers/message"], 200) || undefined,
        trigger: x.annotations?.["workers/triggered_by"],
        from_ci: /GitHub /.test(x.annotations?.["workers/message"] || ""),
      }));
    } catch (e) { row.deployments_error = e.message; }
    return row;
  }));
  return { since: iso(since), workers_total: scripts.length, changed: rows, note: "from_ci=false means a hand deploy; CI deploys every worker on a push to main." };
}

async function cfAudit(env, { hours = 24, limit = 40, include_deploys = false } = {}) {
  const since = Date.now() - clampHours(hours, 24, 24 * 30) * HOUR;
  const d = await cf(env, `/audit_logs?per_page=${Math.min(Number(limit) * 3 || 120, 500)}&direction=desc&since=${iso(since)}`);
  const noisy = new Set(["script_on_subdomain", "patch_settings", "create_version", "create_deployment", "upload"]);
  const rows = (d.result || [])
    .filter((x) => include_deploys || !noisy.has(x.action?.type))
    .slice(0, Math.min(Number(limit) || 40, 150))
    .map((x) => ({
      when: x.when,
      action: x.action?.type,
      info: short(x.action?.info, 220) || undefined,
      ok: x.action?.result,
      resource: [x.resource?.type, x.resource?.id].filter(Boolean).join(":"),
      actor: x.actor?.type === "user" ? "owner" : x.actor?.type, // no emails or IPs
    }));
  return { since: iso(since), changes: rows, note: include_deploys ? undefined : "routine deploy entries hidden (include_deploys:true shows them); see cf_deployments." };
}

async function observe(env, body) {
  return (await cf(env, "/workers/observability/telemetry/query", { method: "POST", body: JSON.stringify(body) })).result;
}

async function prodErrors(env, { hours = 6, worker, include_staging = false, samples = 5 } = {}) {
  const to = Date.now(), from = to - clampHours(hours, 6, 72) * HOUR;
  const filters = [{ key: "$metadata.level", operation: "eq", type: "string", value: "error" }];
  if (worker) filters.push({ key: "$metadata.service", operation: "eq", type: "string", value: worker });
  const base = { timeframe: { from, to }, limit: 50 };
  const [byWorker, byMsg, ev] = await Promise.all([
    observe(env, { ...base, queryId: "hub-err-worker", view: "calculations", parameters: { filters, calculations: [{ operator: "count" }], groupBys: [{ type: "string", value: "$metadata.service" }] } }),
    observe(env, { ...base, queryId: "hub-err-msg", view: "calculations", parameters: { filters, calculations: [{ operator: "count" }], groupBys: [{ type: "string", value: "$metadata.service" }, { type: "string", value: "$metadata.message" }] } }),
    observe(env, { ...base, limit: Math.min(Number(samples) || 5, 20) * 3, queryId: "hub-err-events", view: "events", parameters: { filters } }),
  ]);
  const keep = (svc) => include_staging || worker || !/staging|-test$|^tabbit|harness|arm\d/.test(svc || "");
  const agg = (res) => (res?.calculations?.[0]?.aggregates || []);
  const workers = agg(byWorker).map((a) => ({ worker: a.groupKey, errors: a.count ?? a.value })).filter((r) => keep(r.worker)).sort((a, b) => b.errors - a.errors);
  const top = agg(byMsg).map((a) => {
    const g = Object.fromEntries((a.groups || []).map((x) => [x.key, x.value]));
    return { worker: g["$metadata.service"], message: short(g["$metadata.message"], 220), count: a.count ?? a.value };
  }).filter((r) => keep(r.worker)).sort((a, b) => b.count - a.count).slice(0, 15);
  const recent = (ev?.events?.events || []).filter((e) => keep(e.$metadata?.service)).slice(0, Math.min(Number(samples) || 5, 20)).map((e) => ({
    at: iso(e.timestamp),
    worker: e.$metadata?.service,
    origin: e.$metadata?.origin,
    message: short(e.$metadata?.message || e.source?.message, 300),
    path: e.$workers?.event?.request?.path || undefined,
  }));
  return {
    window: `${iso(from)} → ${iso(to)}`,
    total_errors: workers.reduce((s, r) => s + (r.errors || 0), 0),
    by_worker: workers,
    top_messages: top,
    recent,
    note: include_staging ? undefined : "staging/test/harness/tabbit workers hidden (include_staging:true shows them).",
  };
}

async function alerts(env, { hours = 24 } = {}) {
  const h = clampHours(hours, 24, 24 * 14);
  const to = Date.now(), from = to - h * HOUR;
  const out = { window: `${iso(from)} → ${iso(to)}` };
  const jobs = [
    cf(env, `/alerting/v3/history?per_page=25&since=${iso(from)}&before=${iso(to)}`).then((d) => {
      out.cloudflare_notifications = (d.result || []).map((a) => ({ at: a.sent, name: a.name, type: a.alert_type, body: short(a.alert_body, 300) }));
    }).catch((e) => { out.cloudflare_notifications_error = e.message; }),
    // app-level alerts the workers log themselves, e.g. bio-proxy "SPEND ALERT", andbot-join "draft alarm loop"
    Promise.all(String(env.ALERT_NEEDLES || "SPEND ALERT|alarm loop").split("|").map((needle) =>
      observe(env, {
        queryId: "hub-alert-logs", view: "events", limit: 15, timeframe: { from, to },
        parameters: { filters: [{ key: "$metadata.message", operation: "includes", type: "string", value: needle }] },
      }).then((r) => (r?.events?.events || []).map((e) => ({ at: iso(e.timestamp), match: needle, worker: e.$metadata?.service, level: e.$metadata?.level, message: short(e.$metadata?.message, 260) })))
    )).then((lists) => {
      out.logged_alerts = lists.flat().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 30);
    }).catch((e) => { out.logged_alerts_error = e.message; }),
    health(env).then((r) => { out.health_down = r.checks.filter((c) => !c.ok); }),
  ];
  await Promise.all(jobs);
  return out;
}

async function health(env) {
  const targets = String(env.HEALTH_URLS || "").split(/\s+/).filter(Boolean);
  const checks = await Promise.all(targets.map(async (u) => {
    const t = Date.now();
    try {
      const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "user-agent": "project-hub-mcp health" } });
      return { url: u, status: r.status, ok: r.status < 500, ms: Date.now() - t };
    } catch (e) { return { url: u, ok: false, error: short(e.message, 120), ms: Date.now() - t }; }
  }));
  return { checked_at: iso(Date.now()), checks };
}

// ---------- collaboration (KV) ----------

async function listNotes(env, { limit = 20, topic } = {}) {
  const l = await env.HUB.list({ prefix: "note:" });
  const keys = l.keys.map((k) => k.name).sort().reverse();
  const notes = [];
  for (const k of keys) {
    if (notes.length >= Math.min(Number(limit) || 20, 100)) break;
    const n = await env.HUB.get(k, "json");
    if (n && (!topic || n.topic === topic)) notes.push(n);
  }
  return { notes };
}

async function postNote(env, { text, topic = "general", author = "hub-agent" } = {}) {
  text = String(text || "").trim();
  if (!text) throw new Error("text is required");
  if (text.length > 4000) throw new Error("text over 4000 characters");
  const at = iso(Date.now());
  const id = `note:${at}:${crypto.randomUUID().slice(0, 6)}`;
  const note = { id, at, topic: short(topic, 40), author: short(author, 60), text };
  await env.HUB.put(id, JSON.stringify(note), { expirationTtl: 60 * 60 * 24 * 90 });
  return { saved: note };
}

// 11-24: page annotations from instagent.network/tests (worker test-reports writes annot:n:<padded id>);
// same record shape as the page, so a reply here shows on the page (pin turns green)
async function annotKeys(env) {
  const keys = []; let cursor;
  do { const l = await env.HUB.list({ prefix: "annot:n:", cursor }); keys.push(...l.keys.map((k) => k.name)); cursor = l.list_complete ? null : l.cursor; } while (cursor);
  return keys.sort().reverse();
}
async function annotations(env, { status = "open", author, page, limit = 30 } = {}) {
  const keys = (await annotKeys(env)).slice(0, 200);
  const recs = (await Promise.all(keys.map((k) => env.HUB.get(k, "json")))).filter(Boolean);
  const has = (v, q) => !q || String(v || "").toLowerCase().includes(String(q).toLowerCase());
  const st = String(status || "all").toLowerCase();
  const hit = recs.filter((r) => (st === "all" || (r.status || "open") === st) && has(r.author, author) && has(r.page, page));
  const n = Math.min(Number(limit) || 30, 100);
  return { total: hit.length, annotations: hit.slice(0, n).map(({ selector, ...r }) => r) };
}
async function annotationReply(env, { id, reply, done = true, by = "hub-agent" } = {}) {
  if (id === undefined || id === null || id === "") throw new Error("id is required");
  reply = String(reply || "").trim();
  if (!reply) throw new Error("reply is required");
  if (reply.length > 4000) throw new Error("reply over 4000 characters");
  const key = (await annotKeys(env)).find((k) => Number(k.slice(8)) === Number(id) || k.slice(8) === String(id));
  if (!key) throw new Error(`no annotation ${id}`);
  const r = await env.HUB.get(key, "json");
  r.reply = reply; r.by = short(by, 60); r.replied_at = iso(Date.now());
  if (done) r.status = "done";
  await env.HUB.put(key, JSON.stringify(r));
  await env.HUB.put("annot:ver", String(Date.now()));
  return { saved: r };
}

// 11-24: the whole roster with everyone's fetched context was 73 KB and DingTalk dropped it; the roster is short now
// (role, duties, a one-line background), and one person's full profile + context comes back when asked by name
async function team(env, { name } = {}) {
  const t = await env.HUB.get("team", "json");
  if (!t) throw new Error("team roles not synced yet");
  const q = String(name || "").trim().toLowerCase();
  if (q) {
    const m = t.members.find((x) => [x.name, x.handle, x.profile?.name].filter(Boolean).some((v) => v.toLowerCase().includes(q) || q.includes(v.toLowerCase().replace(/（.*?）|\(.*?\)/g, ""))));
    if (!m) return { error: `没有找到 ${name}`, members: t.members.map((x) => x.name) };
    return { rule: t.rule, profile_rule: t.profile_rule, member: m };
  }
  const brief = (m) => {
    const p = m.profile || {}, c = m.context || {};
    const bits = [p.institution || c.affiliation, c.focus, ...(p.skills || []).slice(0, 2).map((x) => x.label)].filter(Boolean);
    return bits.join("；");
  };
  return {
    rule: t.rule,
    how: "这是名册：每人职责 + 一行背景。要某个人的详细背景（原话和出处），带 name 再调一次。",
    members: t.members.map((m) => ({ name: m.name, role: m.role, owns: m.owns, background: brief(m) })),
  };
}

// A link a team member opens in a browser, so finding a document is not reading it (11-25, Peng: "这种找文档的事情，你不要
// 去读全文啊浪费，你就找到成员可以访问的链接+token地址不就？"). /doc/<slug>?t=<exp>.<sig>: the signature covers that one
// document and the expiry (DOC_LINK_KEY, a key of its own, never the MCP keys), so a link opens one document, ends after
// DOC_LINK_DAYS, and every link stops when the key is changed. Without the key, no links. The security document is
// team-only: it gets no link (read it with hub_read_doc).
const DOC_LINK_DAYS = 30, TEAM_ONLY_KINDS = new Set(["安全"]);
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const docSlug = async (name) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("doc:" + name)))].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
async function docSig(env, slug, exp) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.DOC_LINK_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u((await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${slug}.${exp}`))).slice(0, 18));
}
async function docLink(env, origin, name, now = Date.now()) {
  if (!env.DOC_LINK_KEY) return null;
  const slug = await docSlug(name), exp = Math.floor(now / 1000) + DOC_LINK_DAYS * 86400;
  // (Peng, 11-25: "确定分享出来群成员都能读，或者就丢md文件也别链接": a link only when anyone holding it can open it
  // with no sign-in, which these do; member_readable says so. md_url is the same document as a .md file, same rule)
  const t = `${exp}.${await docSig(env, slug, exp)}`;
  return { url: `${origin}/doc/${slug}?t=${t}`, md_url: `${origin}/doc/${slug}.md?t=${t}`, member_readable: true, expires: new Date(exp * 1000).toISOString() };
}
async function listDocs(env, { query } = {}, origin = "https://hub.and.bot") {
  const idx = (await env.HUB.get("docs:index", "json")) || [];
  // query: every word of it in the name, kind or description (case ignored); the whole catalogue without one
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const hit = words.length ? idx.filter((d) => { const h = `${d.name} ${d.kind || ""} ${d.about || ""}`.toLowerCase(); return words.every((w) => h.includes(w)); }) : idx;
  const docs = await Promise.all(hit.map(async (d) => ({ ...d, raw_url: `${origin}/doc/${await docSlug(d.name)}.md`, ...TEAM_ONLY_KINDS.has(d.kind) ? { team_only: true, member_readable: false } : await docLink(env, origin, d.name) || { member_readable: false } })));
  return { docs, ...words.length ? { matched: docs.length, of: idx.length } : {}, note: `${env.DOC_LINK_KEY ? `member_readable: true = url opens that one document in any browser with no sign-in, for ${DOC_LINK_DAYS} days (md_url: the same as a .md file); give the link and read the text only when asked what is in it. ` : "Links are not set up yet. "}member_readable: false = no link to share: fetch raw_url with your hub key (the whole document as markdown, one call) and send the file. team_only documents stay inside the team.` };
}
// GET /doc/<slug>?t=…: the document as a page, for whoever holds a valid link
// 11-25 (Peng: "所有文档网页里要有个md下载或html下载按钮啊"): the page carries .md and .html download buttons; fmt "html"
// is the same page as a file (without the buttons)
async function serveDoc(env, slug, t, fmt = "", keyed = false) {
  const md = fmt === "md";
  const page = (code, body, extra = {}) => new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${body.title}</title><style>${REPORT_CSS}body{max-width:860px;margin:0 auto}.dl{position:sticky;top:0;display:flex;justify-content:flex-end;gap:8px;padding:8px 0;background:#fff;z-index:1}.dl a{font-size:13px;line-height:1;padding:7px 12px;border:1px solid #d0d0d5;border-radius:6px;color:#222;text-decoration:none;background:#fff}.dl a:hover{background:#f4f4f6}@media print{.dl{display:none}}</style></head><body>${body.html}</body></html>`,
    { status: code, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", ...extra } });
  const m = String(t || "").match(/^(\d{10})\.([A-Za-z0-9_-]{24})$/);
  const no = (why) => page(why === "expired" ? 410 : 403, { title: "hub", html: `<p>${why === "expired" ? "这个链接已过期，请让数字员工重新给一个。" : "链接无效。"}</p>` });
  // (keyed: a hub caller with its own key reads any document as markdown, as hub_read_doc does, whole, in one call)
  if (!keyed) {
    if (!env.DOC_LINK_KEY || !m) return no("invalid");
    const sig = await docSig(env, slug, m[1]);
    if (sig.length !== m[2].length || [...sig].reduce((d, c, i) => d | (c.charCodeAt(0) ^ m[2].charCodeAt(i)), 0)) return no("invalid");
    if (+m[1] * 1000 < Date.now()) return no("expired");
  }
  const idx = (await env.HUB.get("docs:index", "json")) || [];
  let doc = null;
  for (const d of idx) if (await docSlug(d.name) === slug) { doc = d; break; }
  if (!doc || (TEAM_ONLY_KINDS.has(doc.kind) && !keyed)) return no("invalid");
  const text = await env.HUB.get("doc:" + doc.name);
  if (text == null) return no("invalid");
  console.log("doc open", JSON.stringify({ slug, md, keyed }));
  if (md) return new Response(text, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}.md`, "cache-control": "private, no-store", "x-robots-tag": "noindex" } });
  const title = String(doc.name).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  if (fmt === "html") return page(200, { title, html: mdToHtml(text) }, { "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}.html` });
  const q = t ? `?t=${encodeURIComponent(t)}` : "";
  return page(200, { title, html: `<div class="dl"><a href="/doc/${slug}.md${q}" download>下载 .md</a><a href="/doc/${slug}.html${q}" download>下载 .html</a></div>${mdToHtml(text)}` });
}

// 11-25 (interface, for the user: "整个hub的文档目录和上传接口感觉应该共享一下"): anyone with a hub key uploads or
// updates a document, from an agent (hub_put_doc) or a script (PUT /docs); the entry records who and when. Uploaded
// entries are source "upload": the Mac's sync-docs keeps them and never deletes them. 核心 docs belong to the daily
// refresh job and are not overwritten here.
const DOC_KINDS = ["产品", "复盘", "设计", "测试", "工程", "安全", "协作", "其他"];
async function putDoc(env, { name, kind = "其他", about = "", markdown, by } = {}, caller = "") {
  name = String(name || "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 80) throw new Error("name is required (≤80 characters)");
  if (/[\/\n]/.test(name)) throw new Error("name cannot contain / or line breaks");
  kind = String(kind || "其他").trim();
  if (!DOC_KINDS.includes(kind)) throw new Error(`kind must be one of ${DOC_KINDS.join(" / ")}`);
  markdown = String(markdown ?? "");
  if (!markdown.trim()) throw new Error("markdown is required");
  if (markdown.length > 400000) throw new Error("markdown over 400,000 characters; split it");
  by = short(String(by || "").trim() || caller || "unknown", 60);
  const idx = (await env.HUB.get("docs:index", "json")) || [];
  const i = idx.findIndex((d) => d.name === name);
  if (i >= 0 && idx[i].kind === "核心") throw new Error(`"${name}" is a core doc kept by the daily refresh; it cannot be replaced`);
  const now = iso(Date.now());
  const entry = { ...(i >= 0 ? idx[i] : {}), name, kind, about: short(String(about || (i >= 0 ? idx[i].about : "") || ""), 400), chars: markdown.length, updated_at: now, updated_by: by, source: "upload" };
  if (i >= 0) idx[i] = entry; else idx.push(entry);
  await env.HUB.put("doc:" + name, markdown);
  await env.HUB.put("docs:index", JSON.stringify(idx));
  const id = `note:${now}:d${crypto.randomUUID().slice(0, 5)}`;
  await env.HUB.put(id, JSON.stringify({ id, at: now, topic: "文档", author: by, text: `${i >= 0 ? "更新" : "新增"}文档「${name}」（${kind}，${markdown.length} 字）${entry.about ? "：" + entry.about : ""}` }), { expirationTtl: 60 * 60 * 24 * 90 });
  return { saved: entry, created: i < 0 };
}

async function readDoc(env, { name, offset = 0, max_chars = 12000 } = {}) {
  const t = await env.HUB.get("doc:" + name);
  if (t == null) throw new Error(`no doc "${name}"; call hub_docs for the list`);
  const o = Math.max(0, Number(offset) || 0), m = Math.min(Number(max_chars) || 12000, 30000);
  return { name, length: t.length, offset: o, text: t.slice(o, o + m), more: o + m < t.length ? { next_offset: o + m } : undefined };
}

// ---------- overview ----------

// DingTalk gives a tool call ~5 s; the full overview takes 6–8 s. A cron keeps a
// fresh copy of the default (24 h) overview in KV; callers get that copy when it
// is under 5 minutes old. Otherwise each part gets 4 s and late parts say so.
const OVERVIEW_KEY = "cache:overview:24";
async function overview(env, { hours = 24, fresh = false } = {}) {
  const h = clampHours(hours, 24, 24 * 7);
  if (h === 24 && !fresh) {
    const hit = await env.HUB.get(OVERVIEW_KEY, "json").catch(() => null);
    if (hit && Date.now() - Date.parse(hit.generated_at) < 5 * 60e3) return hit;
  }
  const out = await buildOverview(env, h, fresh ? 25e3 : 4e3);
  if (h === 24) await env.HUB.put(OVERVIEW_KEY, JSON.stringify(out), { expirationTtl: 3600 }).catch(() => {});
  return out;
}

async function buildOverview(env, h, budgetMs) {
  const safe = (p) => Promise.race([
    p.catch((e) => ({ error: e.message })),
    new Promise((r) => setTimeout(() => r({ error: `still loading after ${budgetMs / 1000}s; call the specific tool` }), budgetMs)),
  ]);
  const [main, queue, ci, deploys, errors, al, notes] = await Promise.all([
    safe(githubCommits(env, { branch: "main", limit: 6 })),
    safe(releaseQueue(env, { limit: 8 })),
    safe(ciRuns(env, { limit: 5 })),
    safe(cfDeployments(env, { hours: h, limit: 12 })),
    safe(prodErrors(env, { hours: Math.min(h, 24), samples: 3 })),
    safe(alerts(env, { hours: h })),
    safe(listNotes(env, { limit: 5 })),
  ]);
  return {
    generated_at: iso(Date.now()),
    window_hours: h,
    repo: env.GH_REPO,
    main_latest: main.commits ?? main,
    release_queue: queue.waiting_for_release ? { waiting: queue.waiting_for_release, q_branches_total: queue.q_branches_total } : queue,
    ci: ci.runs ?? ci,
    cloudflare_deploys: deploys.changed?.map((d) => ({ worker: d.worker, modified: d.modified, last: d.deployments?.[0] })) ?? deploys,
    production_errors: errors.by_worker ? { total: errors.total_errors, by_worker: errors.by_worker.slice(0, 8), top_messages: errors.top_messages.slice(0, 6) } : errors,
    alerts: al,
    recent_notes: notes.notes ?? notes,
  };
}

// ---------- report pictures (11-25, the user: "Yes, build it") ----------
// A report as one PNG with a public URL, for a chat that shows pictures only from https (DingTalk Markdown). The page is
// drawn by card-render (service binding RENDER, its html method: scripts off, only https pictures, fonts and style
// sheets fetched), kept here in KV for seven days under an id nobody can guess, and served at /img/<id>.png.
const IMG_TTL = 7 * 86400, IMG_HTML_MAX = 200e3;
const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Markdown as chat tools write it: headings, lists, tables, quotes, rules, code, bold, italic, links, pictures
export function mdToHtml(md) {
  const inline = (t) => esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>");
  const lines = String(md || "").replace(/\r\n?/g, "\n").split("\n"), out = [];
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf = []; for (i++; i < lines.length && !/^```/.test(lines[i]); i++) buf.push(lines[i]); out.push(`<pre>${esc(buf.join("\n"))}</pre>`); continue; }
    if (!l.trim()) continue;
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out.push("<hr>"); continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || "") && (lines[i + 1] || "").includes("-")) {
      const head = cells(l), rows = [];
      for (i += 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) rows.push(cells(lines[i]));
      i--;
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const li = (re, tag) => { const items = []; for (; i < lines.length && re.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(re, ""))}</li>`); i--; out.push(`<${tag}>${items.join("")}</${tag}>`); };
    if (/^\s*[-*+]\s+/.test(l)) { li(/^\s*[-*+]\s+/, "ul"); continue; }
    if (/^\s*\d+[.)]\s+/.test(l)) { li(/^\s*\d+[.)]\s+/, "ol"); continue; }
    if (/^>\s?/.test(l)) { const buf = []; for (; i < lines.length && /^>\s?/.test(lines[i]); i++) buf.push(inline(lines[i].replace(/^>\s?/, ""))); i--; out.push(`<blockquote>${buf.join("<br>")}</blockquote>`); continue; }
    const buf = [];
    for (; i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>\s?|\s*[-*+]\s+|\s*\d+[.)]\s+|\s*\|.*\|\s*$)/.test(lines[i]); i++) buf.push(inline(lines[i]));
    i--;
    out.push(`<p>${buf.join("<br>")}</p>`);
  }
  return out.join("\n");
}
const REPORT_CSS = `*{box-sizing:border-box}html,body{margin:0;background:#fff}body{padding:28px 32px;font:15px/1.6 -apple-system,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei","Helvetica Neue",Arial,sans-serif;color:#1c1c1e}
h1{font-size:24px;margin:0 0 14px}h2{font-size:19px;margin:22px 0 10px;padding-bottom:6px;border-bottom:1px solid #e5e5ea}h3{font-size:16px;margin:18px 0 8px}h4{font-size:15px;margin:14px 0 6px}
p{margin:8px 0}ul,ol{margin:8px 0;padding-left:22px}li{margin:3px 0}a{color:#0a66c2;text-decoration:none}
table{border-collapse:collapse;width:100%;margin:12px 0;font-size:14px}th,td{border:1px solid #e5e5ea;padding:7px 10px;text-align:left;vertical-align:top}th{background:#f5f5f7;font-weight:600}
code{background:#f2f2f7;border-radius:4px;padding:1px 5px;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace}pre{background:#f6f6f8;border-radius:8px;padding:12px 14px;overflow:hidden;white-space:pre-wrap;word-break:break-word;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace}
blockquote{margin:10px 0;padding:6px 14px;border-left:3px solid #d1d1d6;color:#48484a}hr{border:0;border-top:1px solid #e5e5ea;margin:18px 0}img{max-width:100%}`;
async function renderReportImage(env, a) {
  const html0 = String(a.html || "").trim(), md = String(a.markdown || "").trim();
  if (!html0 && !md) throw new Error("give html or markdown");
  if (!env.RENDER) throw new Error("the render service is not connected to the hub");
  // a whole page is drawn as it is; a fragment, or Markdown, gets the report's own plain style
  const whole = /<html[\s>]|<!doctype/i.test(html0.slice(0, 400));
  const page = whole ? html0 : `<!doctype html><html><head><meta charset="utf-8"><style>${REPORT_CSS}</style></head><body>${html0 || mdToHtml(md)}</body></html>`;
  if (new TextEncoder().encode(page).byteLength > IMG_HTML_MAX) throw new Error(`too large: ${IMG_HTML_MAX / 1e3} KB of HTML at most (after Markdown is turned into HTML)`);
  const r = await env.RENDER.html(page, { width: +a.width || 800 });
  const png = r?.png instanceof Uint8Array ? r.png : r?.png ? new Uint8Array(r.png) : null;
  if (!png?.byteLength) throw new Error("the render gave no picture");
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.HUB.put(`img:${id}`, png, { expirationTtl: IMG_TTL, metadata: { w: r.width, h: r.height, at: Date.now() } });
  return { url: `https://hub.and.bot/img/${id}.png`, width: r.width, height: r.height, bytes: png.byteLength, expires: iso(Date.now() + IMG_TTL * 1e3), ...r.cut ? { cut: true, note: `the page is ${r.full_height}px tall; the picture stops at 3000px. Split the report into parts for the rest.` } : {} };
}
// GET /img/<id>.png: the picture, to anyone who has its address (the id is 128 random bits); gone after seven days
async function serveImage(env, id) {
  const r = await env.HUB.getWithMetadata(`img:${id}`, "arrayBuffer");
  if (!r?.value) return new Response("not found", { status: 404 });
  return new Response(r.value, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400, immutable", "x-content-type-options": "nosniff" } });
}

// ---------- watch (proactive updates) ----------

// coding tasks handed to Claude Code over A2A (a2a.js)
const claudeTasksList = async (env, n) => (await listTasks(env, n)).map(taskView);
async function claudeTasks(env, { id, limit = 10 } = {}) {
  const all = await claudeTasksList(env, id ? 200 : Math.min(Number(limit) || 10, 40));
  if (id) { const t = all.find((x) => x.id === String(id).replace(/^#/, "")); return t ? { task: t } : { error: `no task #${id}` }; }
  return { tasks: all, refused: await refusedList(env, 10), note: "state: queued（排队）/ working（在做）/ done（做完，分支在 branch，经发布队列上线）/ failed / refused / canceled。" };
}
const W = makeWatch({ iso, short, gh, githubCommits, ciRuns, alerts, health, prodErrors, cfDeployments, cfAudit, listNotes, claudeTasks: claudeTasksList });

// ---------- MCP ----------

const TOOLS = [
  { name: "hub_overview", fn: overview, description: "项目全景（先调这个）：main 最新提交、等待发布的 q/* 分支、CI 最近运行、Cloudflare 最近部署、线上错误统计、告警与服务健康、最新协作留言。",
    inputSchema: { type: "object", properties: { hours: { type: "number", description: "回看小时数，默认 24，最多 168" } } } },
  { name: "github_commits", fn: githubCommits, description: "某分支的最近提交（默认 main；main 上的提交 = 已上线或正在上线）。with_body=true 时带提交说明正文（解决了什么问题、原因、改法都写在这里；多数发布不走 PR）。",
    inputSchema: { type: "object", properties: { branch: { type: "string" }, limit: { type: "number" }, since_hours: { type: "number" }, with_body: { type: "boolean", description: "每条提交带正文 body（标题之后的说明，最多 1500 字）" } } } },
  { name: "release_queue", fn: releaseQueue, description: "发布队列：各会话 push 的 q/<topic> 分支里还没进 main 的（未发布提交数、最后提交、作者、标题，以及 commits：还没进 main 的各提交标题，最多 20 条）。include_merged 时已合入的分支带 last_commits（分支上最后 5 条提交标题）。",
    inputSchema: { type: "object", properties: { limit: { type: "number" }, include_merged: { type: "boolean", description: "同时列出最近已合入 main 的 q/* 分支" } } } },
  { name: "ci_runs", fn: ciRuns, description: "GitHub Actions 最近运行（Cloudflare release 等），失败的会列出失败的 job 和 step。",
    inputSchema: { type: "object", properties: { limit: { type: "number" }, branch: { type: "string" }, only_failed: { type: "boolean" } } } },
  { name: "pull_requests", fn: pullRequests, description: "仓库的 Pull Request 列表（默认 open），每条带正文 body（前 800 字）。",
    inputSchema: { type: "object", properties: { state: { type: "string", enum: ["open", "closed"] }, limit: { type: "number" } } } },
  { name: "cf_deployments", fn: cfDeployments, description: "Cloudflare Workers 变更：时间窗内改过的 Worker 及其部署记录（来自 CI 还是手动、对应的 GitHub 提交）。指定 worker 看它的最近部署。",
    inputSchema: { type: "object", properties: { hours: { type: "number" }, worker: { type: "string" }, limit: { type: "number" } } } },
  { name: "cf_audit_log", fn: cfAudit, description: "Cloudflare 账号审计日志：DNS、路由、密钥、设置、Token 等配置变更（默认隐藏日常部署记录）。",
    inputSchema: { type: "object", properties: { hours: { type: "number" }, limit: { type: "number" }, include_deploys: { type: "boolean" } } } },
  { name: "production_errors", fn: prodErrors, description: "线上错误（Workers Observability）：按 Worker 计数、最多的错误信息、最近几条样例。默认只看正式环境。",
    inputSchema: { type: "object", properties: { hours: { type: "number", description: "默认 6，最多 72" }, worker: { type: "string" }, include_staging: { type: "boolean" }, samples: { type: "number" } } } },
  { name: "alerts", fn: alerts, description: "告警：Cloudflare 通知历史（预算等）、Worker 日志里的告警（SPEND ALERT 花费超限、draft alarm loop、rate limit、quota exceeded 等）、探测失败的服务。",
    inputSchema: { type: "object", properties: { hours: { type: "number" } } } },
  { name: "service_health", fn: health, description: "现在探测各线上服务（relay、aie.and.bot、neu.rip、api、connect、mail、search 等）的状态码和延迟。",
    inputSchema: { type: "object", properties: {} } },
  { name: "hub_notes", fn: listNotes, description: "读协作留言（交接、决定、待办），新的在前。",
    inputSchema: { type: "object", properties: { limit: { type: "number" }, topic: { type: "string" } } } },
  { name: "hub_post_note", fn: postNote, description: "写一条协作留言（交接、决定、待办、谁在做什么），保留 90 天。",
    inputSchema: { type: "object", required: ["text"], properties: { text: { type: "string" }, topic: { type: "string", description: "如 release / incident / neurips / aie / general" }, author: { type: "string" } } } },
  { name: "hub_team", fn: team, description: "团队分工：每个人负责什么（Tom 卓成 agent 架构、路毅 QA、纳塔 安全产品、庆玮 安全工程、少轩 上下文和前端、衣鹏 Networking 规则与算法、Agent Harness、Agent & Model Eval、GTM）。一件事该找谁、告警或失败该谁跟进时调这个，按职责含义判断；要 @ 或联系谁先问提问者。不带参数返回名册（每人职责 + 一行背景），适合「团队都有谁 / 帮大家认识一下」；带 name（如 少轩、Tom）返回这个人的详细背景（neu.rip 预建页的条目和抓取的原文，带出处），适合「介绍一下某人」。",
    inputSchema: { type: "object", properties: { name: { type: "string", description: "某个成员的名字或 handle；不填返回全体名册" } } } },
  { name: "hub_docs", fn: listDocs, description: "列出同步进来的文档，每份带 url / md_url（member_readable=true：任何拿到链接的人不登录就能打开，只开这一份，30 天有效）和 raw_url（用你的 hub key 一次取整份 markdown）。找文档：member_readable=true 就回名字、一句话说明和 url；没有链接时取 raw_url 存成 .md 发文件。不要读全文进对话，被问到内容时才读。query 按名字/类别/说明过滤。安全类 team_only。最核心的是「产品PRD（线上）」和「技术方案（线上）」：按线上真实状态写、每天随 main 自动更新，问任何功能怎么工作、规则、实现时先读这两份。其余按类：产品（产品层、冲刺规划、网络效应文章）、复盘（AIE shanghai 冷启复盘）、设计（前端设计规范、neu.rip spec、Claude Design 原型：入驻、卡片、道具图标）、测试（万人测试推荐策略、动力机制、测试总览、对话测试归因）、工程（架构总览）、安全（审计处理结论 1124）、协作（协作规则、发布队列）。问产品、AIE 复盘数据、设计、组件、原型、测试方案和结果、架构、安全审计修了什么时先调这个。",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "按名字、类别或说明过滤，如「测试 复验」「对话测试」" } } } },
  { name: "hub_updates", fn: W.updates, description: "主动推送用：上次查看之后的新动态（上线完成/失败、CI 失败、PR 新开/合并/关闭、告警、服务不可达/恢复、错误激增、手动部署、Cloudflare 配置变更、进发布队列、新留言、Claude 编码任务接单/完成/失败 kind=claude_task）。每个 subscriber 各记各的进度；定时任务用固定的 subscriber 名。nothing_new=true 表示没有新东西。",
    inputSchema: { type: "object", properties: { subscriber: { type: "string", description: "订阅者名，如 morning / evening / watch" }, level: { type: "string", enum: ["all", "urgent"] }, hours: { type: "number", description: "给了就按时间窗读，不动进度" }, peek: { type: "boolean", description: "只看不推进进度" } } } },
  { name: "claude_tasks", fn: claudeTasks, description: "交给 Claude Code 的编码任务（通过协作 Agent「claude」委派的）：做到哪了、结果摘要、分支、改动的文件。给 id 看某一个，不给看最近的。",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "任务号，如接单时回复里的 #id" }, limit: { type: "number" } } } },
  { name: "hub_annotations", fn: annotations, description: "页面批注：团队在共享测试页 instagent.network/tests 上留的批注（引用的原文、所在章节、批注内容、作者、状态、回复、截图链接）。默认只看未处理的（status=open），新的在前；可按作者（Peng / Tom / 路毅 / 纳塔 / 庆玮 / 少轩）或页面筛选。",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["open", "done", "all"] }, author: { type: "string" }, page: { type: "string" }, limit: { type: "number" } } } },
  { name: "hub_annotation_reply", fn: annotationReply, description: "回复一条页面批注：回复会显示在页面上，done=true（默认）时批注标为已处理、页面上的标记变绿。by 写你的名字。",
    inputSchema: { type: "object", required: ["id", "reply"], properties: { id: { type: "string", description: "批注 id（hub_annotations 返回的 id）" }, reply: { type: "string" }, done: { type: "boolean" }, by: { type: "string" } } } },
  { name: "render_report_image", fn: renderReportImage, description: "把一份报告渲染成一张 PNG 图片，返回公开的 https 地址（放进钉钉 Markdown：![](url)）。传 markdown 或 html 其一：markdown / HTML 片段套用默认报告样式；完整 HTML 页面（含 <html>）按原样渲染。限制：HTML 最多 200 KB；宽 400–1200（默认 800，输出为 2 倍像素）；最高 3000px，超出会截断并返回 cut=true，长报告请分段；页面里的脚本不执行，只加载 https 的图片、字体、样式表。图片保留 7 天，地址任何人可打开，不要放不该公开的内容。",
    inputSchema: { type: "object", properties: { markdown: { type: "string", description: "Markdown 文本（标题、列表、表格、引用、代码、加粗、链接、https 图片）" }, html: { type: "string", description: "HTML 片段或完整页面；与 markdown 二选一" }, width: { type: "number", description: "页面宽度（CSS px），400–1200，默认 800" } } } },
  { name: "hub_put_doc", fn: putDoc, description: "上传或更新一份团队文档（markdown），之后 hub_docs / hub_read_doc 和分享链接都能拿到；同名即更新。记录谁、什么时候传的，并写一条 topic「文档」的协作留言。核心文档（产品PRD / 技术方案）由每天的刷新任务维护，不能覆盖。只传团队文档，不传密钥、个人联系方式或私人聊天。",
    inputSchema: { type: "object", required: ["name", "markdown"], properties: { name: { type: "string", description: "文档名，建议带日期，如「IM 交接 1125」" }, kind: { type: "string", enum: ["产品", "复盘", "设计", "测试", "工程", "安全", "协作", "其他"] }, about: { type: "string", description: "一句话说明这份文档讲什么，hub_docs 里显示" }, markdown: { type: "string" }, by: { type: "string", description: "你的名字" } } } },
  { name: "hub_read_doc", fn: readDoc, description: "读一份团队文档（分段读：offset / max_chars）。",
    inputSchema: { type: "object", required: ["name"], properties: { name: { type: "string" }, offset: { type: "number" }, max_chars: { type: "number" } } } },
];
const BY_NAME = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

async function rpc(env, msg) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "invalid request");
  if (id === undefined) return null; // notification
  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return ok({
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "project-hub", version: "1.0.0" },
        instructions: "Intercontext 项目中枢。用提问者的语言回答：中文提问就用中文回答。先调 hub_overview 看全景，再按需深入：GitHub（github_commits / release_queue / ci_runs / pull_requests）、Cloudflare（cf_deployments / cf_audit_log）、线上（production_errors / alerts / service_health）、协作（hub_notes / hub_post_note / hub_docs / hub_read_doc）、页面批注（hub_annotations / hub_annotation_reply）。push 到 main = 上线正式环境；各会话的成果先进 q/* 分支排队。",
      });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const t = BY_NAME[params?.name];
      if (!t) return fail(-32602, `unknown tool ${params?.name}`);
      try {
        const out = await t.fn(env, params.arguments || {});
        // 11-24: answers came back in English to Chinese questions (the data is mostly English); the reminder rides first
        const note = "【回复语言】用提问者这句话的语言回答：中文提问就全部用中文回答（专有名词可保留英文），不要因为下面的数据是英文就改用英文。";
        return ok({ content: [{ type: "text", text: note + "\n" + JSON.stringify(out) }] });
      } catch (e) {
        console.error("tool failed", t.name, e.message);
        return ok({ content: [{ type: "text", text: `error: ${e.message}` }], isError: true });
      }
    }
    case "resources/list": return ok({ resources: [] });
    case "prompts/list": return ok({ prompts: [] });
    default: return fail(-32601, `method not found: ${method}`);
  }
}

// HUB_KEY is the DingTalk agent's key; HUB_KEYS ("name:key,name:key", 11-24) gives every other connected agent its own
// key, so one can be revoked alone and the log says who called. Returns the caller's name, or "" when not allowed.
function authorized(req, env) {
  const keys = [];
  if (env.HUB_KEY) keys.push(["dingtalk", env.HUB_KEY]);
  for (const part of String(env.HUB_KEYS || "").split(",")) {
    const i = part.indexOf(":");
    if (i > 0 && part.slice(i + 1).trim().length >= 24) keys.push([part.slice(0, i).trim(), part.slice(i + 1).trim()]);
  }
  const h = req.headers;
  const bearer = (h.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const cands = [bearer, h.get("x-api-key"), h.get("api-key"), h.get("apikey")].filter(Boolean).map((s) => s.trim());
  for (const [name, key] of keys) if (cands.some((c) => c.length === key.length && timingSafe(c, key))) return name;
  return "";
}
function timingSafe(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...extra } });

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      await overview(env, { fresh: true }).catch((e) => console.log("overview refresh failed", e.message));
      const r = await W.run(env).catch((e) => ({ error: e.message }));
      if (r.new_events || r.error || r.first) console.log("watch", JSON.stringify(r));
    })());
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    console.log("hub req", JSON.stringify({ m: req.method, p: url.pathname, accept: req.headers.get("accept"), ct: req.headers.get("content-type"), ua: req.headers.get("user-agent"), auth: [...req.headers.keys()].filter((k) => /auth|key/i.test(k)) }));
    if (url.pathname === "/" || url.pathname === "/healthz") return new Response("project-hub mcp: POST /mcp\n", { headers: { "content-type": "text/plain" } });
    const img = req.method === "GET" || req.method === "HEAD" ? url.pathname.match(/^\/img\/([a-f0-9]{32})\.png$/) : null;
    if (img) return serveImage(env, img[1]);
    if (url.pathname === "/docs" && req.method === "PUT") {
      const who = authorized(req, env);
      if (!who) return json({ error: "unauthorized" }, 401);
      let body; try { body = await req.json(); } catch { return json({ error: "body must be JSON {name, kind, about, markdown, by}" }, 400); }
      try { return json(await putDoc(env, body || {}, who)); } catch (e) { return json({ error: e.message }, 400); }
    }
    const doc = req.method === "GET" ? url.pathname.match(/^\/doc\/([a-f0-9]{12})(?:\.(md|html))?$/) : null;
    if (doc) return serveDoc(env, doc[1], url.searchParams.get("t"), doc[2] || "", !!doc[2] && !url.searchParams.get("t") && !!authorized(req, env));
    if (url.pathname === "/a2a" || url.pathname.startsWith("/a2a/") || url.pathname.startsWith("/.well-known/agent")) return handleA2A(req, env, url);
    if (url.pathname !== "/mcp") return new Response("not found", { status: 404 });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { allow: "POST, GET, DELETE, OPTIONS" } });
    const caller = authorized(req, env);
    if (caller && caller !== "dingtalk") console.log("hub caller", caller);
    if (!caller) return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "unauthorized" } }, 401, { "www-authenticate": "Bearer" });
    if (req.method === "GET") return new Response("SSE stream not offered; use POST", { status: 405, headers: { allow: "POST" } });
    if (req.method === "DELETE") return new Response(null, { status: 204 });
    if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
    let body;
    try { body = await req.json(); console.log("hub rpc", JSON.stringify(Array.isArray(body) ? body.map((m) => m.method) : { method: body.method, pv: body.params?.protocolVersion })); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, 400); }
    const batch = Array.isArray(body);
    const out = (await Promise.all((batch ? body : [body]).map((m) => rpc(env, m)))).filter(Boolean);
    if (!out.length) return new Response(null, { status: 202 });
    const hdr = {};
    if (!batch && body.method === "initialize") hdr["mcp-session-id"] = crypto.randomUUID();
    return json(batch ? out : out[0], 200, hdr);
  },
};
