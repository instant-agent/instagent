import { resolveRoute, runRoute } from "../http-routing.js";
import { callW, FULL } from "../event-room.js";
import { dropMember, selfPairs } from "../match.js";
import { IM_NODE } from "./scope.js";
// Read a page of chat drafts and select each eligible profile once. Contacts
// are used only for loading their own thread; the admin response shows profiles.
async function chatPass(env, node, body, pulse, doStub) {
  const page = await env.RL.list({
    prefix: "imdraft:", limit: Math.min(+body.limit || 150, 300),
    ...body.cursor ? { cursor: String(body.cursor) } : {},
  });
  const contacts = page.keys.map((key) => key.name.slice(8));
  const chat = [], skipped = {}, seen = new Set();
  for (let i = 0; i < contacts.length; i += 6) {
    await Promise.all(contacts.slice(i, i + 6).map(async (contact) => {
      const thread = doStub(env.CONTACT, contact + "|enam");
      const result = await thread.roomChatProfile(contact, node).catch(() => ({ skip: "error" }));
      const profile = result.profile;
      const why = !profile ? result.skip : profile.node && profile.node !== node ? "another event" : seen.has(profile.key) ? "same draft" : "";
      if (why) {
        skipped[why] = (skipped[why] || 0) + 1;
        return;
      }
      seen.add(profile.key);
      chat.push(profile);
    }));
  }
  const room = doStub(env.CONTACT, "_eroom");
  const askers = body.cursor ? [] : await room.eroomAskers(node);
  const who = chat.map((p) => ({ key: p.key, name: p.name || "", line: p.line || "", messages: p.said.length, wants: p.wants.length }));
  const next = page.list_complete ? null : page.cursor;
  if (body.dry) return { dry: true, node, chat: who, askers: askers.map((a) => ({ h: a.h, ask: a.ask })), skipped, next };
  const result = await room.eroomPass(node, chat, askers);
  await pulse(env, { kind: "room", node, text: `聊天专场：${chat.length} 位在聊天里说了自己（还没有 bot）、${askers.length} 位有 bot 的人在聊天里说过要找谁 → 排进房间 ${result.queued} 个${next ? "（还有下一页）" : ""}` });
  return { node, ...result, chat: who, askers: askers.map((a) => a.h), skipped, next };
}
// The relay checks admin authentication before dispatching here. Unhandled
// methods and paths continue through its ordinary route fallback.
export const eventRoomRouteDefinitions = [
  {
    id: 'event-room.event', path: '/admin/eroom/:event/:handle', methods: ["POST"], auth: 'admin',
    match: url => { const event = url.pathname.match(/^\/admin\/eroom\/(arrive|update)\/([\w-]+)$/); return event && { event }; },
    handle: async ({ request, url, params: { event }, dependencies: { env, eroomEvent, json } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      const result = await eroomEvent(env, queryNode, {
        kind: event[1], h: event[2].toLowerCase(),
        ...url.searchParams.get("force") === "1" ? { force: true } : {},
      });
      return json(result || { off: true });
    }
  },
  {
    id: 'event-room.ownerpass.run', path: '/admin/eroom/ownerpass', methods: ["POST"], auth: 'admin',
    match: url => url.pathname === '/admin/eroom/ownerpass' ? {} : null,
    handle: async ({ request, url, params: { event }, dependencies: { env, json, doStub } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      const body = await request.json().catch(() => ({}));
      const node = String(body.node || queryNode);
      if (env.EVENT_ROOM !== "on") return json({ off: true });
      return json(await doStub(env.CONTACT, "_eroom").eroomOwnerPass(node, {
        dry: !!body.dry, ...Array.isArray(body.only) ? { only: body.only } : {},
      }));
    }
  },
  {
    id: 'event-room.chatpass', path: '/admin/eroom/chatpass', methods: ["POST"], auth: 'admin',
    match: url => url.pathname === '/admin/eroom/chatpass' ? {} : null,
    handle: async ({ request, url, params: { event }, dependencies: { env, pulse, json, doStub } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      const body = await request.json().catch(() => ({}));
      const node = String(body.node || defaultNode);
      if (env.EVENT_ROOM !== "on") return json({ off: true });
      return json(await chatPass(env, node, body, pulse, doStub));
    }
  },
  {
    id: 'event-room.ownerpass.read', path: '/admin/eroom/ownerpass', methods: ["GET"], auth: 'admin',
    match: url => url.pathname === '/admin/eroom/ownerpass' ? {} : null,
    handle: async ({ request, url, params: { event }, dependencies: { env, json, doStub } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      const run = await doStub(env.CONTACT, "_eroom").eroomOwnerGet(url.searchParams.get("id") || "");
      if (!run?.order) return json(run);
      return json({
        ...run, talking_now: run.active, others: run.order.filter((h) => !run.active.includes(h)),
        ctx: { model: env.EROOM_MODEL || "deepseek/deepseek-v4.1-flash", call_w: callW(env), person_w: FULL.PERSON_W, biggest_call_w: run.w },
      });
    }
  },
  {
    id: 'event-room.drop', path: '/admin/eroom/drop', methods: ["POST"], auth: 'admin',
    match: url => url.pathname === '/admin/eroom/drop' ? {} : null,
    handle: async ({ request, url, params: { event }, dependencies: { env, matchDeps, pulse, json } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      const body = await request.json().catch(() => ({}));
      const node = String(body.node || defaultNode), handle = String(body.handle || "").toLowerCase();
      if (!/^[a-z0-9_-]{2,40}$/.test(handle)) return json({ error: "bad_handle" }, 400);
      const result = await dropMember(env, matchDeps(env), node, handle, {
        dry: body.dry !== false, ...body.whole === true || Array.isArray(body.whole) ? { whole: body.whole === true ? true : body.whole.map(String) } : {},
      });
      if (!result.dry && result.found.length) await pulse(env, { kind: "room", node, text: `把 ${handle} 从 ${result.found.length} 张卡片里撤下（${result.found.map((x) => x.id).join("、")}），没有通知任何人` });
      return json(result);
    }
  },
  {
    id: 'event-room.selfpairs', path: '/admin/eroom/selfpairs', methods: ["GET", "POST"], auth: 'admin',
    match: url => url.pathname === '/admin/eroom/selfpairs' ? {} : null,
    handle: async ({ request, url, params: { event }, dependencies: { env, matchDeps, pulse, json } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
      const node = String(body.node || queryNode);
      const result = await selfPairs(env, matchDeps(env), node, { dry: body.dry !== false, ...body.only === "copy" ? { only: "copy" } : {} });
      if (!result.dry && result.found.length) {
        const names = result.found.map((x) => x.members.map((h) => x.names?.[h] || h).join(" + ")).join("；");
        const text = result.only === "copy" ? `从 ${result.found.length} 张卡片里去掉重复的聊天那份（${names}），没有通知任何人` : `撤回 ${result.found.length} 条把人推荐给自己的卡片（${names}），没有通知任何人`;
        await pulse(env, { kind: "room", node, text });
      }
      return json(result);
    }
  },
  {
    id: 'event-room.status', path: '/admin/eroom', methods: ["GET"], auth: 'admin',
    match: url => url.pathname === '/admin/eroom' ? {} : null,
    handle: async ({ request, url, dependencies: { env, json, doStub } }) => {
      const defaultNode = env.IM_NODE || IM_NODE, queryNode = url.searchParams.get('node') || defaultNode;
      return json({ on: env.EVENT_ROOM === "on", ...await doStub(env.CONTACT, "_eroom").eroomGet() });
    }
  },
];
export function matchEventRoomRoute(request, url) { return resolveRoute(eventRoomRouteDefinitions, request, url); }
// Callers must supply their explicit admin guard; unmatched requests keep the old fallback.
export async function eventRoomRoutes(request, env, url, dependencies, guards) {
  const match = matchEventRoomRoute(request, url);
  return match ? runRoute(match, request, url, { ...dependencies, env }, guards) : null;
}
