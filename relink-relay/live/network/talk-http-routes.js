const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };
const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors } });
const pathMatch = pattern => url => { const m = url.pathname.match(pattern); return m && { id: m[1] }; };

// The legacy endpoint accepts OPTIONS even on an unknown talk path. Calendar
// and state responses keep their existing all-method behavior.
export const talkHttpRoutes = [
  { id: 'talk.preflight', path: '/talk/*', methods: ['OPTIONS'], auth: 'public-handler',
    match: url => url.pathname.startsWith('/talk/') ? {} : null,
    handle: () => new Response(null, { status: 204, headers: cors }) },
  { id: 'talk.calendar', path: '/talk/:id.ics', methods: null, auth: 'public-handler',
    match: pathMatch(/^\/talk\/([a-z0-9-]{3,60})\.ics$/),
    handle: async ({ params: { id }, dependencies: d }) => {
      const t = await d.talkGet(d.env, id);
      if (!t) return out({ error: 'not_found' }, 404);
      const node = await d.env.RL.get(`node:${t.node}`, 'json').catch(() => null);
      return new Response(d.talkIcs(t, node?.venue || ''), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `inline; filename="${t.id}.ics"`, ...cors } });
    } },
  { id: 'talk.vote', path: '/talk/:id/vote', methods: null, auth: 'public-handler',
    match: pathMatch(/^\/talk\/([a-z0-9-]{3,60})\/vote$/),
    handle: async ({ request, params: { id }, dependencies: d }) => {
      const t = await d.talkGet(d.env, id);
      if (!t) return out({ error: 'not_found' }, 404);
      const room = d.talkRoom(d.env, t.id);
      if (request.method !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      const b = await request.json().catch(() => ({})), contact = String(b.contact || ''), o = Number(b.o);
      if (!/^web-[a-z0-9]{6,16}$/.test(contact) || !Number.isInteger(o) || o < 0 || o >= (t.poll?.options || []).length) return out({ error: 'bad_request' }, 400);
      const st = await room.talkVote(contact, o, 'web');
      d.ctx.waitUntil(d.talkRefresh(d.env, t, st.ver, '').catch(() => {}));
      return out(d.talkPublicState(t, st));
    } },
  { id: 'talk.state', path: '/talk/:id', methods: null, auth: 'public-handler',
    match: pathMatch(/^\/talk\/([a-z0-9-]{3,60})$/),
    handle: async ({ params: { id }, dependencies: d }) => {
      const t = await d.talkGet(d.env, id);
      if (!t) return out({ error: 'not_found' }, 404);
      return out(d.talkPublicState(t, await d.talkRoom(d.env, t.id).talkState()));
    } },
  { id: 'talk.not-found', path: '/talk/*', methods: null, auth: 'public-handler',
    match: url => url.pathname.startsWith('/talk/') ? {} : null,
    handle: () => out({ error: 'not_found' }, 404) },
];
