import { nodesWith } from "../node-config.js";

// ---------- Nodes, and what each bot opens to whom ----------
// A node is a scope: a group the owner's agent belongs to (in a personal installation, the one default node), and every
// bot is one too: the people who follow it are its members. What a bot opens, and to whom, is its own list of rules
// (KV policies, one map for everyone): to a node's members, to another bot (that bot, its owner and its followers), to
// its own followers, to the people it shares a node with, or to everyone; and what: everything, its public summary only,
// nothing, or only some kinds of its material or some of its files. Without rules a bot opens everything to the people it
// shares a node with and nothing to anyone else. A node's own layer (what someone does or looks for there) reaches that
// node's members only.
export const NODE_DEFAULT = "personal";
// the node a contact on an IM channel is in when nothing said which (ensureNode)
export const IM_NODE = "personal";
// Nodes one joins only by invitation: a thread joins them only with the node's own code, on a channel an admin set to it,
// by a handoff from a thread already in it, or through a page that checked the person's invitation (x-invite-key +
// x-invite-node, publicChat). Someone already in stays in. Which nodes: those whose entry says join "invite"
// (node-config.js); INVITE_NODES (comma list) replaces that.
export function inviteOnly(env, node) {
  return (env.INVITE_NODES != null ? String(env.INVITE_NODES).split(",") : nodesWith((c) => c.join === "invite")).map((x) => x.trim()).includes(node);
}
export const POLICY_DEFAULT = { rules: [{ to: "members", open: "all" }] };
const GRANT_LEVELS = ["none", "summary", "some", "all"];
let nodeCache = { at: 0, v: null };
export function invalidateNodeState() {
  nodeCache.v = null;
}

export async function nodeState(env, fresh = false) {
  return { ids: [], desc: {}, members: {}, layers: {}, policies: await env.RL.get("policies", "json") || {} };
}
// someone who made their own bot (claimed in some node): only they have an @handle to show, written before the name;
// a preset person or a directory profile is their name only
export function ownBotIn(ns, h) {
  return !!ns?.ids.some((id) => ns.members[id]?.get(h)?.status === "claimed");
}
export const nameTag = (ns, h, name) => `${ownBotIn(ns, h) ? `@${h} ` : ""}${name || h}`;
export function eventsOf(ns, h) {
  return ns.ids.filter((id) => ns.members[id] === null || ns.members[id].has(h));
}
function grantOpen(o) {
  if (typeof o === "string") return { level: GRANT_LEVELS.includes(o) ? o : "none", kinds: [], items: [] };
  return { level: "some", kinds: Array.isArray(o?.kinds) ? o.kinds.map(String) : [], items: Array.isArray(o?.items) ? o.items.map(String) : [] };
}
function grantMerge(a, b) {
  return { level: GRANT_LEVELS[Math.max(GRANT_LEVELS.indexOf(a.level), GRANT_LEVELS.indexOf(b.level))], kinds: [...new Set([...a.kinds, ...b.kinds])], items: [...new Set([...a.items, ...b.items])] };
}
// A node's own scope (node:<id>.scope): "open" (default) lets its members reach whatever bots open to everyone and other
// nodes' public archives; "node" keeps someone who came in only through such nodes to those nodes: their members, their
// archives, what is opened to them by name, and the bots the person follows.
function closedScope(ns, asker) {
  return asker.events.length > 0 && asker.events.every((e) => ns.desc[e]?.scope === "node");
}
// what bot h opens to this asker ({events, follows, self}); "shared" are the events both are in (their layers show)
export function grantFor(ns, h, asker) {
  const shared = eventsOf(ns, h).filter((e) => asker.events.includes(e));
  if (asker.self === h) return { level: "all", kinds: [], items: [], shared, self: true };
  const pol = ns.policies[h] || POLICY_DEFAULT, closed = !shared.length && closedScope(ns, asker);
  let g = grantOpen(closed ? "none" : pol.default || "none");
  for (const r of pol.rules || []) {
    const to = String(r.to || "");
    const hit = to === "*" && !closed || to === "members" && shared.length > 0 || to.startsWith("node:") && asker.events.includes(to.slice(5)) || to === "followers" && asker.follows.includes(h) || to.startsWith("bot:") && (asker.self === to.slice(4) || asker.follows.includes(to.slice(4)));
    if (hit) g = grantMerge(g, grantOpen(r.open));
  }
  // who is asking (their handle, when they have one): an owner's yes to one item opens it to that person (context/share.js)
  return { ...g, shared, ...asker.self ? { asker: asker.self } : {} };
}
// The people this asker can reach, each with what they open to them. The default event's own layer (city, session)
// and other events' layers stay on people who share that event with the asker.
export async function reachFor(env, asker) {
  const ns = await nodeState(env);
  const dir = await env.RL.get("dir", "json") || [];
  const grants = {}, pool = [];
  for (const e of dir) {
    const g = grantFor(ns, e.handle, asker);
    if (g.level === "none") continue;
    grants[e.handle] = g;
    const x = g.shared.includes(NODE_DEFAULT) ? { ...e } : (({ city: _c, session: _s, ...rest }) => rest)(e);
    const evs = g.shared.filter((id) => id !== NODE_DEFAULT).map((id) => {
      const L = ns.layers[id][e.handle] || {}, m = ns.members[id]?.get?.(e.handle) || {};
      return [ns.desc[id].name, m.role, L.focus, L.presence, L.seeking && `looking for: ${L.seeking}`, L.offering && `offering: ${L.offering}`].filter(Boolean).join("; ");
    });
    if (evs.length) x.events = evs.join(" | ");
    if (g.level !== "all") x.reach = g.level;
    pool.push(x);
  }
  // a node's archive: its public documents, asked like a bot but not a person, so never in people search; open to
  // everyone unless the node keeps it to its members
  for (const id of ns.ids) {
    const a = ns.desc[id].archive;
    if (!a?.handle || (a.open === "members" || closedScope(ns, asker)) && !asker.events.includes(id)) continue;
    grants[a.handle] = { level: "all", kinds: [], items: [], shared: asker.events.includes(id) ? [id] : [] };
    pool.push({ handle: a.handle, name: `${ns.desc[id].name} archive`, affiliation: `public archive of ${ns.desc[id].name}: ${a.talks || ""} talks with transcripts, speakers, event information`, kind: "archive", event: id });
  }
  // only the default event in sight: every prompt reads exactly as it did before nodes (an archive aside)
  const onlyDefault = asker.events.length === 1 && asker.events[0] === NODE_DEFAULT && pool.every((x) => x.kind === "archive" || grants[x.handle].shared.includes(NODE_DEFAULT) && grants[x.handle].level === "all");
  return { asker, ns, grants, pool, onlyDefault, names: asker.events.map((id) => ns.desc[id]?.name || id) };
}
export const grantWire = (g) => g ? { level: g.level, kinds: g.kinds || [], items: g.items || [], ...g.directSources ? { directSources: g.directSources } : {}, ...g.self ? { self: true } : {}, ...g.asker ? { asker: g.asker } : {} } : { level: "all", kinds: [], items: [] };
// what a bot tells itself about sharing this turn (a fact from its own rules, not a style rule)
export function shareLine(g) {
  if (!g || g.level === "all") return "";
  if (g.level === "summary") return "Sharing (your own rule for this asker): only who you are and what you work on, from your public summary in CONTEXT. You have nothing else of yours for them here; if they ask for more, say plainly that it is not something you share with them.";
  return `Sharing (your own rule for this asker): only ${[g.kinds?.length && `your ${g.kinds.join(", ")}`, (g.items?.length || g.directSources?.length) && "the material approved for this reader"].filter(Boolean).join(" and ")}, which is what CONTEXT and YOUR CATALOGUE hold. For anything else, say plainly that you do not share it with them.`;
}

// One row per member, in the registry object's own storage, which reads back what was written. A member list kept as one
// KV value and rewritten whole loses members: KV can answer a read right after a write with the value from before it, so
// the next edit builds on a stale list. Each member is a key of its own here (nm:<node>:<handle>): an edit touches only
// the rows it names. The first edit of a node takes over what KV holds once; after that KV is only the copy everyone
// reads, written from these rows.
export async function nodeMembersEditNow(st, env, id, add, remove) {
  const pre = `nm:${id}:`, key = (h) => pre + String(h).toLowerCase();
  const rows = async () => { const out = []; let after; for (;;) { const page = await st.list({ prefix: pre, limit: 1e3, ...after ? { startAfter: after } : {} }); if (!page.size) break; for (const [k, v] of page) { out.push(v); after = k; } if (page.size < 1e3) break; } return out; };
  if (!await st.get(`nm-seeded:${id}`)) {
    // An unreadable or empty list never takes over: the edit fails, nm-seeded stays unset and the take-over is tried again
    // next time. A new node is told apart by KV's own key listing, asked only when the read gave nothing: no key
    // node:<id>:members at all means no list was ever written, so the node starts with no rows; a key that is listed but
    // reads as nothing is a read not to build on. The default node with no key takes the directory, and an unreadable or
    // empty directory fails the same way. A new installation says so with DIR_SEED_EMPTY=on.
    const mk = `node:${id}:members`, open = env.DIR_SEED_EMPTY === "on";
    let cur = await env.RL.get(mk, "json");
    if (!Array.isArray(cur) || !cur.length) {
      if (!open && (await env.RL.list({ prefix: mk, limit: 10 })).keys.some((k) => k.name === mk)) throw new Error(`members seed: ${mk} unreadable or empty, not seeding`);
      cur = [];
      if (id === NODE_DEFAULT) {
        const dir = await env.RL.get("dir", "json");
        if (!open && (!Array.isArray(dir) || !dir.length)) throw new Error("members seed: dir unreadable or empty, not seeding");
        cur = (Array.isArray(dir) ? dir : []).map((e) => ({ handle: e.handle, role: "member", status: "listed", since: new Date().toISOString().slice(0, 10) }));
      }
    }
    const have = new Set((await rows()).map((x) => x.handle));
    const take = cur.filter((x) => x?.handle && !have.has(String(x.handle).toLowerCase()));
    for (let i = 0; i < take.length; i += 100) await st.put(Object.fromEntries(take.slice(i, i + 100).map((x) => [key(x.handle), { ...x, handle: String(x.handle).toLowerCase() }])));
    await st.put(`nm-seeded:${id}`, (new Date()).toISOString());
  }
  const rm = remove.map((x) => key(x));
  for (let i = 0; i < rm.length; i += 100) await st.delete(rm.slice(i, i + 100));
  const adds = add.filter((x) => x?.handle).map((x) => ({ handle: String(x.handle).toLowerCase(), role: x.role || "attendee", status: x.status || "simulated", since: x.since || (new Date()).toISOString().slice(0, 10) }));
  for (let i = 0; i < adds.length; i += 100) await st.put(Object.fromEntries(adds.slice(i, i + 100).map((x) => [key(x.handle), x])));
  const next = (await rows()).sort((a, b) => String(a.since || "").localeCompare(String(b.since || "")) || a.handle.localeCompare(b.handle));
  await env.RL.put(`node:${id}:members`, JSON.stringify(next));
  invalidateNodeState();
  return next;
}
