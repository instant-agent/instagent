import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { Miniflare } = requireWorkers('miniflare');

test('links issued by Connect reach their owner’s Vault through the public HTTP entry', async (t) => {
  const runtime = new Miniflare({ workers: [
    {
      name: 'relay-fixture',
      modules: true,
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      serviceBindings: { CONNECT: { name: 'connect', entrypoint: 'Connect' } },
      script: `export default {
        async fetch(request, env) {
          const [method, ...args] = await request.json();
          return Response.json(await env.CONNECT[method](...args));
        }
      }`,
    },
    {
      name: 'connect',
      modules: true,
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      modulesRoot: fileURLToPath(new URL('../../', import.meta.url)),
      scriptPath: fileURLToPath(new URL('../worker.js', import.meta.url)),
      modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }],
      durableObjects: { VAULT: { className: 'Vault', useSQLite: true } },
      bindings: { VAULT_KEY: Buffer.alloc(32, 5).toString('base64'), ORIGIN: 'https://connect.test', PUBLIC_ORIGIN: 'https://www.neu.rip' },
      outboundService: () => new Response('Unexpected external call', { status: 503 }),
    },
  ] });
  t.after(() => runtime.dispose());
  const connect = await runtime.getWorker('connect');
  const call = async (...args) => (await runtime.dispatchFetch('https://relay.test/', {
    method: 'POST', body: JSON.stringify(args),
  })).json();

  const link = await call('link', 'owner-a', 'ics', 'en');
  assert.equal(link.expires_minutes, 1440);
  assert.match(link.url, /^https:\/\/connect\.test\/c\/[a-z0-9]{12}$/);
  assert.equal((await connect.fetch(link.url)).status, 200);
  assert.equal((await connect.fetch('https://connect.test/c/doesnotexist')).status, 410);

  const { url } = await call('feed', 'owner-a', 'friend');
  const calendar = await connect.fetch(url);
  assert.match(calendar.headers.get('content-type'), /text\/calendar/);
  assert.match(await calendar.text(), /BEGIN:VCALENDAR/);
  await call('unshare', 'owner-b', 'friend');
  assert.equal((await connect.fetch(url)).status, 200);
  await call('unshare', 'owner-a', 'friend');
  assert.equal((await connect.fetch(url)).status, 410);
});

// 11-30, the user: "谷歌连接成功后，当前无法返回页面": a page that sends someone to sign in with ?back= gets them back.
// Luma stands in for every sign-in here (Google's goes through Composio, which this run cannot reach); the address is kept with
// the code, carried through the sign-in, and only neu.rip's own addresses are taken
test('a sign-in started with ?back= offers the way back to neu.rip, and only to neu.rip', async (t) => {
  const runtime = new Miniflare({ workers: [
    {
      name: 'relay-fixture', modules: true, compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      serviceBindings: { CONNECT: { name: 'connect', entrypoint: 'Connect' } },
      script: `export default { async fetch(request, env) { const [method, ...args] = await request.json(); return Response.json(await env.CONNECT[method](...args)); } }`,
    },
    {
      name: 'connect', modules: true, compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      modulesRoot: fileURLToPath(new URL('../../', import.meta.url)),
      scriptPath: fileURLToPath(new URL('../worker.js', import.meta.url)),
      modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }],
      durableObjects: { VAULT: { className: 'Vault', useSQLite: true } },
      bindings: { VAULT_KEY: Buffer.alloc(32, 5).toString('base64'), ORIGIN: 'https://connect.test', PUBLIC_ORIGIN: 'https://www.neu.rip' },
      outboundService: () => new Response('Unexpected external call', { status: 503 }),
    },
  ] });
  t.after(() => runtime.dispose());
  const connect = await runtime.getWorker('connect');
  const call = async (...args) => (await runtime.dispatchFetch('https://relay.test/', { method: 'POST', body: JSON.stringify(args) })).json();
  const back = 'https://www.neu.rip/context?conn=luma#context';
  // the sign-in is refused at Luma: the page that says so has the button back
  const signIn = async (link, to) => {
    const go = await connect.fetch(`${link}?back=${encodeURIComponent(to)}`, { redirect: 'manual' });
    assert.equal(go.status, 302);
    const state = new URL(go.headers.get('location')).searchParams.get('state');
    return connect.fetch(`https://connect.test/oauth/luma/callback?state=${encodeURIComponent(state)}&error=access_denied`);
  };
  const ok = await (await signIn((await call('link', 'owner-a', 'luma', 'zh')).url, back)).text();
  assert.match(ok, /没有连上/);
  assert.ok(ok.includes('href="https://www.neu.rip/context?conn=luma#context"'), 'the way back is on the page');
  const evil = await (await signIn((await call('link', 'owner-b', 'luma', 'zh')).url, 'https://evil.example/x')).text();
  assert.doesNotMatch(evil, /evil\.example|返回 neu\.rip/);
  // an expired link still offers the way back
  assert.match(await (await connect.fetch(`https://connect.test/c/doesnotexist?back=${encodeURIComponent(back)}`)).text(), /返回 neu\.rip/);
});

// every row of neu.rip's "Add connectors" comes back: the seven Composio sign-ins (Composio stood in for here),
// Apple Calendar's pasted link (a stand-in calendar), and Luma above
test('every connector on /context ends on a done page that goes back to neu.rip', async (t) => {
  let callback = '', pendingProfile;
  const outbound = async (req) => {
    const u = new URL(req.url);
    if (u.hostname === 'backend.composio.dev') {
      if (u.pathname.endsWith('/tool_router/session')) return Response.json({ session_id: 's1' });
      if (u.pathname.endsWith('/link')) { callback = (await req.json()).callback_url; return Response.json({ redirect_url: 'https://auth.example/signin', connected_account_id: 'ca_1' }); }
      if (u.pathname.endsWith('/connected_accounts/ca_1')) return Response.json({ status: 'ACTIVE' });
      if (u.pathname.endsWith('/tools/execute/proxy')) {
        const { endpoint } = await req.json();
        if (endpoint.endsWith('/users/me/profile')) {
          if (pendingProfile) {
            pendingProfile.started.resolve();
            await pendingProfile.resume.promise;
          }
          return Response.json({ successful: true, data: { emailAddress: 'mailbox@example.com' } });
        }
      }
      return Response.json({ successful: true, data: {} });
    }
    if (u.hostname === 'calendar.example' || u.hostname === 'api.lu.ma') return new Response('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n', { headers: { 'content-type': 'text/calendar' } });
    return new Response('Unexpected external call', { status: 503 });
  };
  const runtime = new Miniflare({ workers: [
    {
      name: 'relay-fixture', modules: true, compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      serviceBindings: { CONNECT: { name: 'connect', entrypoint: 'Connect' } },
      durableObjects: { CONNECT_VAULT: { className: 'Vault', scriptName: 'connect' } },
      script: `export default { async fetch(request, env) {
        const [method, ...args] = await request.json();
        if (method === 'ingestTestMail') {
          const vault = env.CONNECT_VAULT.get(env.CONNECT_VAULT.idFromName(args[0]));
          return Response.json(await vault.mailIn(...args));
        }
        return Response.json(await env.CONNECT[method](...args));
      } }`,
    },
    {
      name: 'connect', modules: true, compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      modulesRoot: fileURLToPath(new URL('../../', import.meta.url)),
      scriptPath: fileURLToPath(new URL('../worker.js', import.meta.url)),
      modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }],
      durableObjects: { VAULT: { className: 'Vault', useSQLite: true } },
      bindings: { VAULT_KEY: Buffer.alloc(32, 5).toString('base64'), ORIGIN: 'https://connect.test', PUBLIC_ORIGIN: 'https://www.neu.rip', MAIL_DOMAIN: 'fixture.example', COMPOSIO_API_KEY: 'test-key', ...Object.fromEntries(['gmail', 'google', 'outlook', 'calendly', 'calcom', 'eventbrite', 'zoom', 'googlemeet', 'notion', 'github', 'googledrive', 'googledocs', 'youtube', 'linkedin', 'hubspot'].map(p => ['COMPOSIO_' + p.toUpperCase() + '_AUTH_CONFIG', 'fixture-' + p])) },
      outboundService: outbound,
    },
  ] });
  t.after(() => runtime.dispose());
  const connect = await runtime.getWorker('connect');
  const call = async (...args) => (await runtime.dispatchFetch('https://relay.test/', { method: 'POST', body: JSON.stringify(args) })).json();
  const backOf = (k) => `https://www.neu.rip/context?conn=${k}#context`;
  const wentBack = (html, k) => html.includes(`location.replace(${JSON.stringify(backOf(k))})`) && html.includes(`href="${backOf(k)}"`);
  // the rows of context.html's MCPS and the provider each asks the relay for
  for (const [row, provider] of [['gmail', 'gmail'], ['google', 'google'], ['outlook', 'outlook'], ['calendly', 'calendly'], ['calcom', 'calcom'], ['eventbrite', 'eventbrite'], ['notion', 'notion']]) {
    const { url } = await call('link', `owner-${row}`, provider, 'zh');
    const go = await connect.fetch(`${url}?back=${encodeURIComponent(backOf(row))}`, { redirect: 'manual' });
    assert.equal(go.status, 302, row);
    assert.equal(go.headers.get('location'), 'https://auth.example/signin', row);
    const done = await connect.fetch(`${callback}&status=success`);
    const html = await done.text();
    assert.equal(done.status, 200, `${row}: ${html.slice(0, 300)}`);
    assert.ok(wentBack(html, row), `${row} goes back`);
    assert.match(html, new RegExp(`<h1>${{ gmail: 'Gmail', google: 'Google 日历', outlook: 'Outlook', calendly: 'Calendly', calcom: 'Cal\\.com', eventbrite: 'Eventbrite', notion: 'Notion' }[row]}连上了</h1>`), `${row} named`);
    const st = await call('status', `owner-${row}`);
    assert.ok(st.connections.some((c) => c.provider === provider && c.status === 'ok'), `${row} connected`);
  }
  // Apple Calendar: the choice page, a pasted link, then back
  const { url } = await call('link', 'owner-ics', 'ics', 'zh');
  assert.equal((await connect.fetch(`${url}?back=${encodeURIComponent(backOf('ics'))}`)).status, 200);
  const done = await connect.fetch(url, { method: 'POST', body: new URLSearchParams({ k: 'icloud', url: 'https://calendar.example/me.ics' }) });
  const html = await done.text();
  assert.equal(done.status, 200, html.slice(0, 300));
  assert.ok(wentBack(html, 'ics'), 'Apple Calendar goes back');
  // a Luma calendar link pasted under Apple Calendar: kept as Luma's (luma_ics), which the page shows on Luma's row,
  // and switching Luma off removes it
  const luma = await call('link', 'owner-lics', 'ics', 'zh');
  assert.equal((await connect.fetch(luma.url, { method: 'POST', body: new URLSearchParams({ k: 'icloud', url: 'https://api.lu.ma/ics/get?entity=usr-test' }) })).status, 200);
  assert.deepEqual((await call('status', 'owner-lics')).connections.map((c) => c.provider), ['luma_ics']);
  assert.equal((await call('disconnect', 'owner-lics', 'luma')).had, true);
  assert.deepEqual((await call('status', 'owner-lics')).connections, []);

  const { address } = await call('forwarding', 'owner-gmail', false);
  const token = address.match(/^cal-([a-z2-7]{20})@/)[1];
  const start = new Date(Date.now() + 3 * 86_400_000).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const invite = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:mail-fixture',
    `DTSTART:${start}`, 'DURATION:PT1H', 'SUMMARY:Fixture sync', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const mail = { from: 'sender@example.com', subject: 'Friday sync', at: Date.now(), text: '', ics: [invite], token };
  const feed = (await call('feed', 'owner-gmail')).url;
  assert.deepEqual(await call('ingestTestMail', 'owner-gmail', { ...mail, forwarder: 'other@example.com' }),
    { ok: false, why: 'unauthorized' });
  assert.equal((await call('status', 'owner-gmail')).forwarding.mails, 0);
  assert.doesNotMatch(await (await connect.fetch(feed)).text(), /SUMMARY:Fixture sync/);
  assert.deepEqual(await call('ingestTestMail', 'owner-gmail', { ...mail, forwarder: 'mailbox@example.com' }),
    { ok: true, receipts: 0, invites: 1 });
  assert.equal((await call('status', 'owner-gmail')).forwarding.mails, 1);
  assert.match(await (await connect.fetch(feed)).text(), /SUMMARY:Fixture sync/);
  pendingProfile = { started: Promise.withResolvers(), resume: Promise.withResolvers() };
  const inFlight = call('ingestTestMail', 'owner-gmail', {
    ...mail, forwarder: 'mailbox@example.com', ics: [invite.replace('mail-fixture', 'in-flight-fixture').replace('Fixture sync', 'In-flight fixture')],
  });
  await pendingProfile.started.promise;
  let rotated;
  try { rotated = await call('forwarding', 'owner-gmail', true); }
  finally { pendingProfile.resume.resolve(); }
  assert.notEqual(rotated.address, address);
  assert.deepEqual(await inFlight, { ok: false, why: 'unauthorized' });
  pendingProfile = undefined;
  assert.deepEqual((await call('status', 'owner-gmail')).forwarding, { mails: 0, last: null });
  assert.deepEqual(await call('forwarding', 'owner-gmail', false), rotated);
  assert.doesNotMatch(await (await connect.fetch(feed)).text(), /SUMMARY:In-flight fixture/);
  assert.deepEqual(await call('ingestTestMail', 'owner-gmail', { ...mail, forwarder: 'mailbox@example.com' }),
    { ok: false, why: 'unauthorized' });
});
