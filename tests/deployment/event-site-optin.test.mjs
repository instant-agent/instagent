import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import aie from '../../relink-onepager/aie-site/worker.js';
import neurips from '../../relink-onepager/neurips-site/worker.js';

for (const [worker, host, node] of [[aie, 'aie.and.bot', 'aie-shanghai-2026'], [neurips, 'www.neu.rip', 'neurips-2026']]) {
  test(host + ' gets the opt-in from production even when the web session is on staging', async () => {
    const requests = [];
    const env = {
      RELAY: { fetch: req => { requests.push(req); return Response.json({ phone: '+12025550123' }); } },
      STAGING: { fetch: () => assert.fail('opt-in sent to staging') },
      NR_DEFAULT_ENV: 'test', TESTENV_CODE: 'fixture',
    };
    const url = 'https://' + host + '/im/optin?channel=sms&node=' + node + '&code=FICTEST&lang=zh&extra=ignored';
    const headers = { cookie: 'fixture=true', 'x-testenv': 'fixture', 'x-bridge-key': 'fixture' };
    const response = await worker.fetch(new Request(url, { headers }), env);
    assert.equal((await response.json()).phone, '+12025550123');
    assert.equal(requests[0].url, 'https://relink-relay.luckily-app.workers.dev/optin?channel=sms&node=' + node + '&code=FICTEST&lang=zh');
    for (const name of Object.keys(headers)) assert.equal(requests[0].headers.get(name), null);
    assert.equal((await worker.fetch(new Request(url, { method: 'POST', headers }), env)).status, 405);
    assert.equal(requests.length, 1);
  });
}

test('AIE can retry a failed opt-in without losing its web handoff, language or test channel', async () => {
  const html = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
  const source = html.slice(html.indexOf('  function viaOptin(ch){'), html.indexOf('  function handOut('));
  const requests = [], cards = [], location = { href: '' };
  const responses = [new Response('Unavailable', { status: 503 }), Response.json({ phone: null }),
    Response.json({ phone: '+12025550123', body: 'Fixture opt-in' })];
  const choose = new Function('fetch', 'add', 'location', 'esc', 'L', source + `
    var NODE = 'aie-shanghai-2026', ROLE = 'FICTEST', lang = 'zh', ios = false, phone = false;
    var HANDLINK = true, HAND = 'FIXTURE2', handWait, TEST = true, TESTLINE = 'fixture stage';
    function handoff() {}
    return viaOptin;`)(async url => { requests.push(url); return responses.shift(); },
    html => cards.push(html), location, String, (zh, en) => zh);
  for (let i = 0; i < 2; i++) {
    await choose('whatsapp');
    assert.equal(location.href, '');
    assert.match(cards[i], /data-go="whatsapp"/);
  }
  await choose('whatsapp');
  const link = new URL(location.href);
  assert.equal(link.origin + link.pathname, 'https://wa.me/12025550123');
  assert.equal(link.searchParams.get('text'), 'Fixture opt-in 接上网页 FIXTURE2 fixture stage');
  assert.deepEqual(requests, Array(3).fill('/im/optin?channel=whatsapp&node=aie-shanghai-2026&code=FICTEST&lang=zh'));
});
