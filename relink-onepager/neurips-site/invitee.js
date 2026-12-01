// An invited person's own contact candidates on www.neu.rip (11-29, docs/INVITEE-CONTEXT.md §6): read from the contacts
// service (CONTACTS, instagent-neurips-contacts) for the invitation this browser holds and no one else's. Behind
// INVITEE_CONTACTS: "on" for everyone invited, "sims" only for the invitee ids in INVITEE_TEST_IDS, anything else off.
import { inviteeIdOf } from "../neurips-contacts/contacts.js";

export { inviteeIdOf };

export function inviteeOn(env, id) {
  if (!env.CONTACTS || !id) return false;
  if (env.INVITEE_CONTACTS === "on") return true;
  return env.INVITEE_CONTACTS === "sims" && String(env.INVITEE_TEST_IDS || "").split(/[\s,]+/).includes(id);
}

// which relay this browser talks to (/t/<code>, or the test relay by default), as the site's own fetch decides it
export function testenvOf(req, env) {
  const switched = !!(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || ""));
  return switched || !!(env.STAGING && env.TESTENV_CODE && env.NR_DEFAULT_ENV === "test");
}

// the invitation's candidates for its own page, masked; the first look counts as the invitation opened
// handleOf: the person's bot, asked for only when there is something to give it (no lookup while the switch is off)
export async function inviteeForMe(env, ctx, inv, handleOf, req) {
  const id = inviteeIdOf(inv);
  if (!inviteeOn(env, id)) return null;
  const got = await env.CONTACTS.candidatesFor(id).catch(() => null);
  if (!got) return null;
  if (got.invitee.status === "prepared" || got.invitee.status === "invited") ctx?.waitUntil?.(env.CONTACTS.opened(id).catch(() => null));
  // accepted with a bot of their own but not given to it yet (the bot came after the acceptance): give it now
  if (got.invitee.accepted && (!got.invitee.seeded || canStageCrawl(req, env, ctx))) {
    const handle = typeof handleOf === "function" ? await handleOf().catch(() => "") : handleOf;
    if (handle && !got.invitee.seeded) ctx?.waitUntil?.(seedNow(env, id, handle, testenvOf(req, env)).catch(() => null));
    if (handle) stageCrawlMerge(req, env, ctx, got.invitee.id || id, handle);
  }
  return { status: got.invitee.status, accepted: got.invitee.accepted, seeded: got.invitee.seeded, items: got.items };
}

const mergeTriggers = new Map();
const MERGE_RETRY_MS = 5 * 60_000;
const canStageCrawl = (req, env, ctx) => !!(ctx?.waitUntil && env.STAGING_JOIN && env.ADOPT_KEY && testenvOf(req, env));

function stageCrawlMerge(req, env, ctx, id, handle) {
  if (!canStageCrawl(req, env, ctx)) return;
  const key = `${id}:${handle}`, now = Date.now();
  if ((mergeTriggers.get(key) || 0) > now) return;
  mergeTriggers.delete(key);
  if (mergeTriggers.size >= 1024) mergeTriggers.delete(mergeTriggers.keys().next().value);
  mergeTriggers.set(key, now + MERGE_RETRY_MS);
  ctx.waitUntil(env.STAGING_JOIN.fetch(new Request("https://join/join/api/adopt", {
    method: "POST", headers: { "content-type": "application/json", "x-adopt-key": env.ADOPT_KEY },
    body: JSON.stringify({ handle, node: "neurips-2026", person_id: id, merge_only: true }),
    signal: AbortSignal.timeout(6000),
  })).then(async (response) => {
    if (!response.ok) mergeTriggers.delete(key);
    await response.body?.cancel();
  }).catch(() => mergeTriggers.delete(key)));
}

// their candidates into their own agent: the relay takes them only on this site's word for that handle
export async function seedNow(env, id, handle, testenv) {
  if (!handle || !env.AGENT_VOUCH_KEY) return { seeded: false, why: "no_bot" };
  const s = await env.CONTACTS.seedFor(id);
  if (!s) return { seeded: false, why: "not_accepted" };
  if (!(await env.CONTACTS.bindHandle(id, handle))?.ok) return { seeded: false, why: "person_conflict" };
  const svc = testenv ? env.STAGING : env.RELAY, host = testenv ? "relink-relay-staging.luckily-app.workers.dev" : "relink-relay.luckily-app.workers.dev";
  if (!svc) return { seeded: false, why: "no_relay" };
  const items = [...s.items, ...(s.rejected || []).map((x) => ({ ...x, origin: "crawl", status: "rejected" }))].map((x) => ({ ...x, origin: x.origin === "crawl" && x.primary ? "invite" : x.origin }));
  const headers = { "content-type": "application/json", "x-agent-key": env.AGENT_VOUCH_KEY, "x-agent-handle": handle };
  if (testenv) headers["x-testenv"] = String(env.TESTENV_CODE || "");
  const r = await svc.fetch(new Request(`https://${host}/contact-seed/${handle}`, { method: "POST", headers, body: JSON.stringify({ items }) }));
  if (!r.ok) return { seeded: false, why: `relay_${r.status}` };
  await env.CONTACTS.seeded(id, handle);
  return { seeded: true };
}

// a write from this site's own page: same origin, the page's marker header, JSON
function ownPage(req, u) {
  return req.method === "POST" && req.headers.get("x-andbot-request") === "1" && req.headers.get("origin") === u.origin
    && /^application\/json\b/.test(req.headers.get("content-type") || "");
}

// POST /api/invitee/reveal {ref} · /decide {ref, yes} · /accept {} — the invited person's own page only
export async function inviteeApi(req, env, ctx, u, { invited, botOf, json }) {
  const op = u.pathname.slice("/api/invitee/".length);
  if (!["reveal", "decide", "accept"].includes(op)) return json({ error: "not_found" }, {}, 404);
  if (!ownPage(req, u)) return json({ error: "forbidden" }, {}, 403);
  const inv = await invited(req, env), id = inviteeIdOf(inv);
  if (!inviteeOn(env, id)) return json({ error: "not_invited" }, {}, 403);
  const b = await req.json().catch(() => ({})) || {};
  const priv = { "cache-control": "private, no-store" };
  if (op === "reveal") {
    const r = await env.CONTACTS.reveal(id, String(b.ref || ""));
    return r ? json(r, priv) : json({ error: "not_found" }, priv, 404);
  }
  if (op === "decide") {
    if (typeof b.yes !== "boolean") return json({ error: "bad_value" }, priv, 400);
    const r = await env.CONTACTS.decide(id, String(b.ref || ""), b.yes);
    return r ? json(r, priv) : json({ error: "not_found" }, priv, 404);
  }
  const a = await env.CONTACTS.accept(id);
  if (!a) return json({ error: "not_found" }, priv, 404);
  const handle = await botOf(env, inv).catch(() => "");
  const personId = a.invitee?.id || id;
  if (handle) stageCrawlMerge(req, env, ctx, personId, handle);
  else if (canStageCrawl(req, env, ctx) && /^[a-f0-9]{16}$/.test(b.draft || "")) {
    const token = req.headers.get("x-join-token") || "";
    if (/^[a-f0-9]{32}$/.test(token)) {
      ctx.waitUntil(env.STAGING_JOIN.fetch(new Request("https://join/join/api/adopt", {
        method: "POST", headers: { "content-type": "application/json", "x-adopt-key": env.ADOPT_KEY, "x-join-token": token, cookie: req.headers.get("cookie") || "" },
        body: JSON.stringify({ draft: b.draft, person_id: personId, merge_only: true }),
        signal: AbortSignal.timeout(6000),
      })).then((response) => response.body?.cancel()).catch(() => null));
    }
  }
  const seed = handle ? await seedNow(env, id, handle, testenvOf(req, env)).catch(() => ({ seeded: false, why: "error" })) : { seeded: false, why: "no_bot" };
  return json({ invitee: { status: "accepted", accepted: true, seeded: !!seed.seeded }, seed: seed.seeded ? "done" : seed.why }, priv);
}
