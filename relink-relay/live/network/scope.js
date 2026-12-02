import { nodesWith } from "../node-config.js";
import { presetAgentsOf } from "../preset-agents.js";

// ---------- Nodes, and what each bot opens to whom (10-15) ----------
// A node is a scope. An event (a conference) is a node, and so is every bot: the people who follow it are its members.
// A person has one bot, the same in every node they are in. What a bot opens, and to whom, is its own list of rules
// (KV policies, one map for everyone): to an event's members, to another bot (that bot, its owner and its followers),
// to its own followers, to the people it shares an event with, or to everyone; and what: everything, its public
// summary only, nothing, or only some kinds of its material or some of its files. Without rules a bot opens everything
// to the people it shares an event with and nothing to anyone else, so two events do not see each other. An event's
// own layer (where someone presents, what they look for there) reaches that event's members only.
export const NODE_DEFAULT = "neurips-2026";
// the event a contact on an IM channel is in when nothing said which (ensureNode); setup already assumes it
export const IM_NODE = "aie-shanghai-2026";
// Events one joins only by invitation (11-21, the user: "早期是我们的邀请制。观察一段后可以裂变邀请，但没有邀请无法开放随时加入";
// "任何人进入，如果没有从特邀token进入，就必须去进行相关的注册"). Until then a web page's node, a connector's ?node=, an opt-in
// link's node or an app's start parameter joined any event, so anyone could name NeurIPS and reach its members. For these
// events a thread now joins only with the event's own code, on a channel an admin set to it (imcfg), by a handoff from
// a thread already in it, or through a page of ours that checked the person's invitation and says so with our key
// (x-invite-key + x-invite-node, publicChat). Someone already in stays in. Which events: those whose entry says
// join "invite" (node-config.js); INVITE_NODES (comma list) replaces that; the test environment stays open (the user: "只是在测试调试环境下我可以随便进入").
export function inviteOnly(env, node) {
  return env.RELAY_ENV !== "staging" && (env.INVITE_NODES != null ? String(env.INVITE_NODES).split(",") : nodesWith((c) => c.join === "invite")).map((x) => x.trim()).includes(node);
}
export const POLICY_DEFAULT = { rules: [{ to: "members", open: "all" }] };
const GRANT_LEVELS = ["none", "summary", "some", "all"];
let nodeCache = { at: 0, v: null };
export function invalidateNodeState() {
  nodeCache.v = null;
}

export async function nodeState(env, fresh = false) {
  if (env.INTERCONTEXT_NETWORK === "off") {
    return { ids: [], desc: {}, members: {}, layers: {}, policies: await env.RL.get("policies", "json") || {} };
  }
  if (!fresh && nodeCache.v && Date.now() - nodeCache.at < 3e4) return nodeCache.v;
  const ids = await env.RL.get("nodes", "json") || [NODE_DEFAULT];
  const rows = await Promise.all(ids.map((id) => Promise.all([env.RL.get(`node:${id}`, "json"), env.RL.get(`node:${id}:members`, "json"), env.RL.get(`node:${id}:layers`, "json")])));
  const v = { ids, desc: {}, members: {}, layers: {}, policies: await env.RL.get("policies", "json") || {} };
  ids.forEach((id, i) => {
    const [d, m, l] = rows[i];
    v.desc[id] = { id, name: id, ...d || {} };
    // until its member list is written, the default event is everyone in the directory (as before nodes)
    v.members[id] = m ? new Map(m.map((x) => [x.handle, x])) : id === NODE_DEFAULT ? null : new Map();
    v.layers[id] = l || {};
  });
  nodeCache = { at: Date.now(), v };
  return v;
}
// someone who made their own bot (claimed in some event): only they have an @handle to show, written before the name
// (11-04, the user: "如果有 handle，就写在名字前面吧，也就是在各种对话介绍这个人的时候"); a preset speaker or a directory
// profile is their name only
export function ownBotIn(ns, h) {
  return h === "yipeng" || !!ns?.ids.some((id) => ns.members[id]?.get(h)?.status === "claimed");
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
// An event's own scope (10-15, node:<id>.scope): "open" (default) lets its members reach whatever bots open to
// everyone and other events' public archives; "node" keeps someone who came in only through such events to those
// events: their members, their archives, what is opened to them by name, and the bots the person follows.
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
  // an event's archive (10-15): its public documents (talks with transcripts, event information), asked like a bot
  // but not a person, so never in people search; open to everyone unless the event keeps it to its members
  for (const id of ns.ids) {
    const a = ns.desc[id].archive;
    if (!a?.handle || (a.open === "members" || closedScope(ns, asker)) && !asker.events.includes(id)) continue;
    grants[a.handle] = { level: "all", kinds: [], items: [], shared: asker.events.includes(id) ? [id] : [] };
    pool.push({ handle: a.handle, name: `${ns.desc[id].name} archive`, affiliation: `public archive of ${ns.desc[id].name}: ${a.talks || ""} talks with transcripts, speakers, event information`, kind: "archive", event: id });
  }
  // an event's preset agents (preset-agents.js, 11-23): its own content, for its members, asked like a bot
  for (const id of asker.events) for (const o of presetAgentsOf(id)) {
    if (pool.some((x) => x.handle === o.handle)) continue;
    grants[o.handle] = { level: "all", kinds: [], items: [], shared: [id] };
    pool.push({ handle: o.handle, name: o.name, affiliation: `preset agent of ${ns.desc[id]?.name || id}: ${o.holds}`, kind: "archive", presetAgent: o.mode, event: id });
  }
  // only the default event in sight: every prompt reads exactly as it did before nodes (an archive aside)
  const onlyDefault = asker.events.length === 1 && asker.events[0] === NODE_DEFAULT && pool.every((x) => x.kind === "archive" || grants[x.handle].shared.includes(NODE_DEFAULT) && grants[x.handle].level === "all");
  return { asker, ns, grants, pool, onlyDefault, names: asker.events.map((id) => ns.desc[id]?.name || id) };
}
export const grantWire = (g) => g ? { level: g.level, kinds: g.kinds || [], items: g.items || [], ...g.directSources ? { directSources: g.directSources } : {}, ...g.self ? { self: true } : {}, ...g.asker ? { asker: g.asker } : {} } : { level: "none", kinds: [], items: [] };
// what a bot tells itself about sharing this turn (a fact from its own rules, not a style rule)
export function shareLine(g) {
  if (!g || g.level === "all") return "";
  if (g.level === "summary") return "Sharing (your own rule for this asker): only who you are and what you work on, from your public summary in CONTEXT. You have nothing else of yours for them here; if they ask for more, say plainly that it is not something you share with them.";
  return `Sharing (your own rule for this asker): only ${[g.kinds?.length && `your ${g.kinds.join(", ")}`, g.items?.length && "some of your files"].filter(Boolean).join(" and ")}, which is what CONTEXT and YOUR CATALOGUE hold. For anything else, say plainly that you do not share it with them.`;
}

// One row a member, in the registry object's own storage, which reads back what was written (11-22, the user, on
// members lost while 500 CV people were listed: "这也太差了。。。不能接受啊"). The list was one KV value read, changed and
// written back whole: edits came one at a time, but KV answers a read made right after a write with the value from
// before it, so the next edit was built on a list without the last addition and wrote that member away (11-20: about
// 18 of 131 lost, and the unlisted writes stopped at 990). Now each member is a key of its own here (nm:<event>:<handle>):
// an edit touches only the rows it names and never rewrites anyone else, whatever KV says. The first edit of an event
// takes over what KV holds once; after that KV is only the copy everyone reads, written from these rows.
export async function nodeMembersEditNow(st, env, id, add, remove) {
  const pre = `nm:${id}:`, key = (h) => pre + String(h).toLowerCase();
  const rows = async () => { const out = []; let after; for (;;) { const page = await st.list({ prefix: pre, limit: 1e3, ...after ? { startAfter: after } : {} }); if (!page.size) break; for (const [k, v] of page) { out.push(v); after = k; } if (page.size < 1e3) break; } return out; };
  if (!await st.get(`nm-seeded:${id}`)) {
    // an unreadable or empty list never takes over (11-25, as the directory seed in dir-store.js): the event was marked
    // seeded with no rows, so the next edit published a list of the new members alone and everyone before them was gone.
    // The edit fails instead, nm-seeded stays unset and the take-over is tried again next time. A new event is told
    // apart by KV's own key listing, asked only when the read gave nothing: no key node:<id>:members at all means no
    // list was ever written, so there is nobody to lose and the event starts with no rows; a key that is listed but
    // read as nothing (or as an empty list) is a read not to build on. The default event with no key takes the
    // directory as before, and an unreadable or empty dir fails the same way. A new environment says so with
    // DIR_SEED_EMPTY=on, as for the directory.
    const mk = `node:${id}:members`, open = env.DIR_SEED_EMPTY === "on";
    let cur = await env.RL.get(mk, "json");
    if (!Array.isArray(cur) || !cur.length) {
      if (!open && (await env.RL.list({ prefix: mk, limit: 10 })).keys.some((k) => k.name === mk)) throw new Error(`members seed: ${mk} unreadable or empty, not seeding`);
      cur = [];
      if (id === NODE_DEFAULT) {
        const dir = await env.RL.get("dir", "json");
        if (!open && (!Array.isArray(dir) || !dir.length)) throw new Error("members seed: dir unreadable or empty, not seeding");
        cur = (Array.isArray(dir) ? dir : []).map((e) => ({ handle: e.handle, role: "author", status: e.handle === "yipeng" ? "claimed" : "simulated", since: "2026-10-07" }));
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
