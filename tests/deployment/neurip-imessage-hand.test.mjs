// neu.rip's iMessage and WhatsApp buttons (11-28, the user on shaoxuan.neu.rip/t/<token>: tapped iMessage, sent
// "I'm in!" with Loop's opt-in code, and got "还没收到你的资料" as someone new): the page's chat runs on the test
// environment, Loop's webhook lands in production, and production sends a contact on only for a hand code the test
// environment made. The opt-in text carries the visit's hand code, as Feishu, DingTalk and WeChat already do.
// The page's own viaOptin and handoff, run with stand-ins for the relay and the phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const a = page.indexOf('var OPTIN = {};'), b = page.indexOf('function toApp(', a);
assert.ok(a > 0 && b > a, 'OPTIN .. toApp');

// what production's /optin answers: Loop's opt-in text with its code, the claim code only when production knows it
const LOOP_BODY = 'I\'m in!\n\n"#jFFm-!gwSa"';
const run = ({ me = {}, hand = 'HABCDEF2', optin = { channel: 'sms', phone: '+15550100', body: LOOP_BODY }, zh = false, ios = true, phone = true, handFails = false } = {}) => {
  const calls = [], cards = [], location = { href: '' };
  let next = hand;
  const fetch = async (url, opt = {}) => {
    calls.push({ url, body: opt.body || null });
    if (String(url).includes('/optin')) return Response.json(typeof optin === 'function' ? optin() : optin);
    if (url === '/api/handoff') {
      if (handFails) throw new Error('offline');
      const code = next; next = 'HQRSTUV4';
      return { json: async () => ({ code }) };
    }
    throw new Error(`unexpected ${url}`);
  };
  const L = (z, e) => zh ? z : e;
  const M = new Function('fetch', 'location', 'add', 'esc', 'API', 'NODE', 'ME', 'lang', 'ios', 'phone', 'L', 'session', 'claimWait',
    `${page.slice(a, b)}\nreturn { viaOptin, handoff, primeIm };`)(fetch, location, html => cards.push(html), String, '/api', 'neurips-2026', me, zh ? 'zh' : 'en', ios, phone, L,
    async () => ({ principal: { contact: 'web-abc123' } }), async () => {});
  return { M, calls, cards, location };
};
const bodyOf = (href) => decodeURIComponent((href.match(/[?&](?:body|text)=(.*)$/) || [])[1] || '');

test('iMessage: the opt-in text carries the visit’s hand code after Loop’s own code', async () => {
  const { M, calls, location } = run({ me: { profile: true, wanted: 'QMK9J4CE' } });
  await M.viaOptin('sms');
  assert.match(location.href, /^sms:\+15550100&body=/);
  assert.equal(bodyOf(location.href), `${LOOP_BODY} From the web HABCDEF2`);
  // the hand carries their claim code, made by the relay this page talks to
  const h = calls.find((c) => c.url === '/api/handoff');
  assert.equal(JSON.parse(h.body).role, 'QMK9J4CE');
  // still asked of production, with the claim code
  assert.ok(calls.some((c) => c.url.startsWith('/im/optin?channel=sms&node=neurips-2026&code=QMK9J4CE')));
});

test('WhatsApp and Chinese: the same hand, in the page’s language; a code is used once', async () => {
  const { M, calls, location } = run({ zh: true, optin: { channel: 'whatsapp', phone: '+15550100', body: '来啦\n\n"#k7f3-xyz"' } });
  await M.viaOptin('whatsapp');
  assert.match(location.href, /^https:\/\/wa\.me\/15550100\?text=/);
  assert.equal(bodyOf(location.href), '来啦\n\n"#k7f3-xyz" 接上网页 HABCDEF2');
  // a fresh code waits for the next button
  await M.viaOptin('whatsapp');
  assert.equal(bodyOf(location.href), '来啦\n\n"#k7f3-xyz" 接上网页 HQRSTUV4');
  assert.equal(calls.filter((c) => c.url === '/api/handoff').length >= 2, true);
});

test('no hand code (the relay unreachable): Loop’s text as before', async () => {
  const { M, location } = run({ handFails: true, ios: false });
  await M.viaOptin('sms');
  assert.equal(location.href, `sms:+15550100?body=${encodeURIComponent(LOOP_BODY)}`);
});


test('a computer without Messages (not a Mac) keeps a usable launch link and the same message for manual entry', async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, configurable: true });
  try {
  const { M, cards, location } = run({ phone: false, ios: false });
  await M.viaOptin('sms');
  assert.equal(location.href, '');
  assert.match(cards[0], /href="sms:\+15550100\?body=/);
  assert.ok(cards[0].includes(encodeURIComponent(LOOP_BODY + ' From the web HABCDEF2')));
  assert.ok(cards[0].includes('<code>' + LOOP_BODY + ' From the web HABCDEF2</code>'));
  } finally { if (was) Object.defineProperty(globalThis, 'navigator', was); }
});

test('an unavailable number leaves a retry on the page and preserves the original handoff', async () => {
  let attempts = 0;
  const { M, cards, location, calls } = run({ optin: () => ++attempts === 1 ? { phone: null } : { phone: '+15550100', body: LOOP_BODY } });
  await M.viaOptin('sms');
  assert.equal(location.href, '');
  assert.match(cards[0], /data-go="imessage"/);
  await M.viaOptin('sms');
  assert.equal(bodyOf(location.href), LOOP_BODY + ' From the web HABCDEF2');
  assert.equal(calls.filter(c => c.url.startsWith('/im/optin?')).length, 2);
});

test('a Mac opens Messages at once, with the hand code in the message (11-30, the user: 点击就跳转)', async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh)' }, configurable: true });
  try {
    const { M, cards, location } = run({ phone: false, ios: false });
    await M.viaOptin('sms');
    assert.equal(cards.length, 0);
    assert.equal(bodyOf(location.href), `${LOOP_BODY} From the web HABCDEF2`);
  } finally { if (was) Object.defineProperty(globalThis, 'navigator', was); }
});

test('asked ahead when the apps list shows: the tap builds the link inside itself, with no wait', async () => {
  const { M, calls, location } = run({});
  M.primeIm();
  await new Promise((r) => setTimeout(r, 20));
  const before = calls.length;
  const p = M.viaOptin('sms');
  // set before any await: the link opens while the tap still counts
  assert.equal(bodyOf(location.href), `${LOOP_BODY} From the web HABCDEF2`);
  await p;
  assert.equal(calls.slice(before).filter((c) => c.url.startsWith('/im/optin?')).length, 0);
});
