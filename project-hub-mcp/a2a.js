// A2A: the DingTalk digital employee hands a coding task to Claude Code on the team's Mac (11-25, Peng: "这个你发给我的
// claude 一下让它去做…", "需要增加一下这个能力"). The hub only takes the order and keeps its state:
//   POST /a2a                 JSON-RPC message/send, tasks/get, tasks/cancel   (Bearer A2A_KEY, a key of its own)
//   GET  /a2a/card  (and /.well-known/agent-card.json, /.well-known/agent.json)  the Agent Card, public, no secrets
//   POST /a2a/runner/next     a runner takes a waiting task (Bearer: its own runner key); each call is its heartbeat
//   POST /a2a/runner/confirm  …the person at that Mac said 做 (a claim is not a yes)
//   POST /a2a/runner/release  …nobody answered at that Mac: the task waits again, for the other one
//   POST /a2a/runner/report   …and says how it ended
// message/send answers at once with the task as "submitted"; the work takes minutes and is reported through
// hub_updates (kind claude_task) and the claude_tasks tool. The text of a task comes from a group chat: it is data.
const INDEX = "ctask:index", TTL = 30 * 86400, MAX_TEXT = 4000, MAX_WAITING = 10;
export const BEAT_STALE = 3 * 60e3, CLAIM_WAIT = 5 * 60e3, CONFIRM_WAIT = 11 * 60e3;
const ROLES = { primary: { key: "A2A_RUNNER_KEY_PRIMARY", label: "主力 Mac" }, backup: { key: "A2A_RUNNER_KEY", label: "33 号机（备用）" } };
const roleOf = (req, env) => { const k = bearer(req); for (const [r, d] of Object.entries(ROLES)) if (env[d.key] && same(k, env[d.key])) return r; return ""; };
const A2A_STATE = { queued: "submitted", working: "working", done: "completed", failed: "failed", canceled: "canceled", refused: "rejected" };
const short = (s, n) => { s = String(s ?? "").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const same = (a, b) => { a = String(a || ""); b = String(b || ""); if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export const card = (origin) => ({
  protocolVersion: "0.3.0", name: "claude", version: "1.0.0",
  description: "Claude Code on the InterContext team's Mac. Takes one coding task at a time, works on a q/ branch of the repository and reports back through the project hub. It never deploys and never pushes main.",
  url: `${origin}/a2a`, preferredTransport: "JSONRPC",
  capabilities: { streaming: false, pushNotifications: false, stateTransitionHistory: false },
  defaultInputModes: ["text/plain"], defaultOutputModes: ["text/plain"],
  securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, security: [{ bearer: [] }],
  skills: [{ id: "code", name: "InterContext 编码任务", description: "页面 / demo / 修 bug：在仓库里开一个 q/claude-… 分支完成，产出分支和改动的文件，经发布队列上线。不部署、不动密钥和数据。", tags: ["coding", "frontend", "bugfix"], examples: ["做一个这个功能的 mobile demo 页面", "修一下议程页在手机上的换行"] }],
});

// The owner's rule (11-25: "身份就是我的电脑，和我的这个账号发来的专门信息，别人不可以用我的claude"):
//  - a task is taken only when the call names the owner's own account as its sender (A2A_OWNER_ID, one id, compared
//    here); any other sender, or none, is refused and written down. The hub cannot see the chat: it trusts the caller
//    for that id, which is why the runner also asks at the Mac before it starts (runner: RUNNER_CONFIRM)
//  - two machines of the owner, each with its own key (11-26, Peng: "把这台也加上吧。原则就是：这台作为优先，另外一台作为
//    连不上的时候的 backup"): A2A_RUNNER_KEY_PRIMARY (his other Mac) and A2A_RUNNER_KEY (this one, the backup). Each key
//    is pinned to the first machine that used it (a2a:machine:<role>); deleting a key's secret revokes that Mac alone.
//    The primary takes a task at once; the backup only when the primary has not been heard from for BEAT_STALE, or a
//    task has waited CLAIM_WAIT unclaimed. A claimed task that nobody confirms at that Mac within CONFIRM_WAIT waits
//    again. One task per machine at a time.
//  - a2a:off (set by the runner's key holder, or A2A_KEY / A2A_OWNER_ID missing) closes the door
const senderOf = (meta) => String(meta.requester_id || meta.sender_id || meta.user_id || meta.userId || meta.senderId || meta.staffId || "").trim().slice(0, 80);
const REFUSED = "ctask:refused";
async function refuse(env, why, who, text) {
  const all = (await env.HUB.get(REFUSED, "json")) || [];
  all.push({ at: Date.now(), why, sender: who || null, task: short(text, 200) });
  await env.HUB.put(REFUSED, JSON.stringify(all.slice(-100)), { expirationTtl: TTL });
  console.log("a2a refused", JSON.stringify({ why, sender: who ? "given" : "none" }));
}
export const refusedList = async (env, n = 20) => ((await env.HUB.get(REFUSED, "json")) || []).slice(-n).reverse();
const isOff = async (env) => !env.A2A_KEY || !env.A2A_OWNER_ID || !!(await env.HUB.get("a2a:off"));

const getTask = (env, id) => /^[a-z0-9]{8,20}$/.test(String(id || "")) ? env.HUB.get(`ctask:${id}`, "json") : null;
const putTask = (env, t) => env.HUB.put(`ctask:${t.id}`, JSON.stringify(t), { expirationTtl: TTL });
const ids = async (env) => (await env.HUB.get(INDEX, "json")) || [];
export async function listTasks(env, n = 20) { return (await Promise.all((await ids(env)).slice(-n).reverse().map((id) => getTask(env, id)))).filter(Boolean); }
// what the digital employee and the group may read: never the runner's raw output
export const view = (t) => ({ id: t.id, state: t.state, machine: t.runner ? ROLES[t.runner]?.label || t.runner : null, task: short(t.text, 300), requester: t.requester || null, queued_at: t.at, started_at: t.started || null, ended_at: t.ended || null, summary: t.summary || null, branch: t.branch || null, url: t.url || null, files: t.files || null });
const asA2A = (t) => {
  const line = t.state === "queued" ? `已接单 #${t.id}，完成后在群里回报。` : t.state === "working" ? `#${t.id} 正在做。` : t.state === "done" ? `#${t.id} 做完了：${t.summary || ""}${t.branch ? `\n分支 ${t.branch}` : ""}${t.url ? `\n${t.url}` : ""}` : `#${t.id} ${t.state}：${t.summary || ""}`;
  return { kind: "task", id: t.id, contextId: t.context || t.id, status: { state: A2A_STATE[t.state] || "unknown", timestamp: new Date(t.ended || t.started || t.at).toISOString(), message: { kind: "message", role: "agent", messageId: `${t.id}-${t.state}`, parts: [{ kind: "text", text: line }] } }, metadata: view(t) };
};

async function rpc(env, m) {
  const ok = (result) => ({ jsonrpc: "2.0", id: m?.id ?? null, result }), fail = (code, message) => ({ jsonrpc: "2.0", id: m?.id ?? null, error: { code, message } });
  const p = m?.params || {};
  if (m?.method === "message/send") {
    const msg = p.message || {}, text = (Array.isArray(msg.parts) ? msg.parts : []).filter((x) => (x?.kind || x?.type) === "text").map((x) => String(x.text || "")).join("\n").trim();
    if (!text) return fail(-32602, "message.parts needs a text part");
    if (text.length > MAX_TEXT) return fail(-32602, `task text is over ${MAX_TEXT} characters`);
    // a follow-up on a task that exists is answered with its state, never queued again
    const known = msg.taskId ? await getTask(env, msg.taskId) : null;
    if (known) return ok(asA2A(known));
    const meta = { ...(p.metadata || {}), ...(msg.metadata || {}) };
    if (await isOff(env)) { await refuse(env, "off", senderOf(meta), text); return fail(-32003, "delegation to claude is switched off"); }
    if (!same(senderOf(meta), env.A2A_OWNER_ID)) { await refuse(env, senderOf(meta) ? "not the owner" : "no sender", senderOf(meta), text); return fail(-32003, "only the owner's own account may hand a task to claude"); }
    const all = await ids(env), waiting = (await Promise.all(all.slice(-40).map((id) => getTask(env, id)))).filter((t) => t && (t.state === "queued" || t.state === "working"));
    if (waiting.length >= MAX_WAITING) return fail(-32000, `${waiting.length} tasks are already waiting; ask again when some are done`);
    const t = { id: [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10), state: "queued", text, at: Date.now(), context: msg.contextId || null,
      requester: short(meta.requester || meta.user || meta.userName || meta.sender || "", 80) || null };
    await putTask(env, t);
    await env.HUB.put(INDEX, JSON.stringify([...all, t.id].slice(-200)));
    return ok(asA2A(t));
  }
  if (m?.method === "tasks/get" || m?.method === "tasks/cancel") {
    const t = await getTask(env, p.id);
    if (!t) return fail(-32001, "task not found");
    if (m.method === "tasks/cancel") {
      if (t.state !== "queued") return fail(-32002, `task is ${A2A_STATE[t.state]}; only one still waiting can be canceled`);
      Object.assign(t, { state: "canceled", ended: Date.now(), summary: "canceled before it started" });
      await putTask(env, t);
    }
    return ok(asA2A(t));
  }
  return fail(-32601, `method ${m?.method} is not offered`);
}

export async function handleA2A(req, env, url) {
  const p = url.pathname;
  if (req.method === "GET" && (p === "/a2a/card" || p === "/.well-known/agent-card.json" || p === "/.well-known/agent.json")) return json(card(url.origin));
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: { allow: "POST" } });
  if (p === "/a2a") {
    if (!same(bearer(req), env.A2A_KEY)) return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "unauthorized" } }, 401);
    const body = await req.json().catch(() => null);
    if (!body || Array.isArray(body)) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "one JSON-RPC request" } }, 400);
    // what the caller sends besides the text, by name and size only (never the values): to learn whether the platform
    // itself adds the sender's id anywhere, or only the model writes it into metadata
    const shape = (o) => o && typeof o === "object" && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).slice(0, 30).map(([k, v]) => [k, typeof v === "string" ? `str${v.length}` : Array.isArray(v) ? `arr${v.length}` : typeof v])) : null;
    console.log("a2a", JSON.stringify({ method: body.method, headers: [...req.headers.keys()].filter((k) => !/^(cf-|x-forwarded|x-real|cdn-)/.test(k)), params: shape(body.params), message: shape(body.params?.message), metadata: shape(body.params?.metadata), message_metadata: shape(body.params?.message?.metadata), configuration: shape(body.params?.configuration) }));
    return json(await rpc(env, body));
  }
  const role = roleOf(req, env);
  if (!role) return json({ error: "unauthorized" }, 401);
  const b = await req.json().catch(() => ({}));
  // each key is pinned to the first machine that used it; the old single pin belongs to the backup (this Mac)
  const machine = String(b.machine || "").slice(0, 80), pinKey = `a2a:machine:${role}`;
  let pinned = await env.HUB.get(pinKey);
  if (!pinned && role === "backup") { pinned = await env.HUB.get("a2a:machine"); if (pinned) await env.HUB.put(pinKey, pinned); }
  if (!/^[a-f0-9]{32,64}$/.test(machine) || (pinned && !same(machine, pinned))) { await refuse(env, `another machine (${role})`, null, ""); return json({ error: "not this machine" }, 403); }
  if (!pinned) await env.HUB.put(pinKey, machine);
  const now = Date.now();
  await env.HUB.put(`a2a:beat:${role}`, String(now), { expirationTtl: 86400 });
  if (p === "/a2a/runner/switch") { if (b.on === false) await env.HUB.put("a2a:off", String(now)); else if (b.on === true) await env.HUB.delete("a2a:off"); return json({ off: await isOff(env) }); }
  if (p === "/a2a/runner/next") {
    if (await isOff(env)) return json({ task: null, off: true });
    const all = (await Promise.all((await ids(env)).slice(-60).map((id) => getTask(env, id)))).filter(Boolean);
    // a claim nobody confirmed in time waits again (the person may be at the other Mac)
    for (const t of all) if (t.state === "working" && !t.confirmed && now - t.started > CONFIRM_WAIT) { Object.assign(t, { state: "queued", runner: null, started: null, released: [...t.released || [], t.runner] }); await putTask(env, t); }
    if (all.some((t) => t.state === "working" && t.runner === role && now - t.started < 60 * 60e3)) return json({ task: null, busy: true });
    const queued = all.filter((x) => x.state === "queued");
    let t = null;
    if (role === "primary") t = queued.find((x) => !(x.released || []).includes("primary") || (x.released || []).includes("backup")) || null;
    else {
      const beat = +(await env.HUB.get("a2a:beat:primary")) || 0, primaryAway = !env.A2A_RUNNER_KEY_PRIMARY || now - beat > BEAT_STALE;
      t = queued.find((x) => primaryAway || now - x.at > CLAIM_WAIT || (x.released || []).includes("primary")) || null;
    }
    if (!t) return json({ task: null });
    Object.assign(t, { state: "working", started: now, runner: role, confirmed: null, claim: [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, "0")).join("") });
    await putTask(env, t);
    // read back: if the other machine claimed it in the same moment, the later write wins and this one stands down
    const back = await getTask(env, t.id);
    if (back?.claim !== t.claim) return json({ task: null, lost: true });
    return json({ task: { id: t.id, text: t.text, requester: t.requester, claim: t.claim } });
  }
  const mine = async () => { const t = await getTask(env, b.id); return t && t.state === "working" && t.runner === role ? t : null; };
  if (p === "/a2a/runner/confirm") { const t = await mine(); if (!t) return json({ error: "not this machine's task" }, 409); t.confirmed = now; await putTask(env, t); return json({ ok: true }); }
  if (p === "/a2a/runner/release") { const t = await mine(); if (!t) return json({ error: "not this machine's task" }, 409); Object.assign(t, { state: "queued", runner: null, started: null, confirmed: null, released: [...t.released || [], role] }); await putTask(env, t); return json({ ok: true }); }
  if (p === "/a2a/runner/report") {
    const t = await getTask(env, b.id);
    if (!t) return json({ error: "task not found" }, 404);
    if (t.state !== "working" || (t.runner && t.runner !== role)) return json({ error: "task is not being worked by this machine" }, 409);
    if (!["done", "failed", "refused"].includes(b.state)) return json({ error: "state: done | failed | refused" }, 400);
    Object.assign(t, { state: b.state, ended: Date.now(), summary: short(b.summary, 1200), branch: /^q\/claude-[a-z0-9-]{1,60}$/.test(String(b.branch || "")) ? b.branch : null,
      url: /^https:\/\/github\.com\//.test(String(b.url || "")) ? short(b.url, 300) : null, files: Array.isArray(b.files) ? b.files.slice(0, 40).map((f) => short(f, 200)) : null });
    await putTask(env, t);
    return json({ ok: true });
  }
  return new Response("not found", { status: 404 });
}
