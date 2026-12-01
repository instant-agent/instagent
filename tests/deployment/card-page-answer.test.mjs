import { CARD_PAGE_TTL, cardPageSeal, cardPageOpen, deckAnswer } from '../../relink-relay/live/instant/card-answer.js';
import { deckPage } from '../../relink-relay/live/instant/card-pages.js';
import { dingtalkKnockOpts, dtTapsPut } from '../../relink-relay/live/instant/dingtalk.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-05 follow-ups to card-options: (1) the WeChat link a card becomes when picture and menu don't both fit opens the
// card's page with 想认识 / 稍后 / 不了 on it, for its one viewer only (a sealed token in the link, never the contact in the
// clear); a tap there answers that card as a chat tap does. (2) DingTalk request cards carry their four answers as buttons,
// each button's words kept with the request and matched exactly on the way back.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const site = readFileSync(new URL('../../relink-onepager/aie-site/worker.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const env = { OPS_KEY: 'test-ops-key' };
const DECK = 'abcdef0123456789';
const CONTACT = 'web-kfictional01';

test('page token: sealed for one viewer, one card, one deck; forged, edited, moved or old tokens open to nothing', async () => {
  const tok = await cardPageSeal(env, { contact: CONTACT, match: 'e-card1', deck: DECK, zh: true });
  assert.match(tok, /^[A-Za-z0-9_-]{40,600}$/);
  assert.ok(tok.length < 220, `short enough for a link (${tok.length})`);
  // the contact is never readable in the link
  assert.ok(!tok.includes(CONTACT));
  assert.ok(!Buffer.from(tok, 'base64url').toString('latin1').includes(CONTACT));
  assert.deepEqual(await cardPageOpen(env, tok, DECK), { contact: CONTACT, match: 'e-card1', deck: DECK, zh: true });
  assert.equal(await cardPageOpen(env, tok, 'abcdef0123456780'), null, 'another deck');
  assert.equal(await cardPageOpen({ OPS_KEY: 'other' }, tok, DECK), null, 'another key');
  const flip = tok.slice(0, 30) + (tok[30] === 'A' ? 'B' : 'A') + tok.slice(31);
  assert.equal(await cardPageOpen(env, flip, DECK), null, 'edited');
  assert.equal(await cardPageOpen(env, tok, DECK, Date.now() + CARD_PAGE_TTL + 1e3), null, 'expired');
  assert.equal(await cardPageOpen(env, 'x'.repeat(60), DECK), null, 'garbage');
  assert.equal(await cardPageOpen(env, '', DECK), null);
  assert.equal(await cardPageSeal({}, { contact: CONTACT, match: 'e', deck: DECK }), null, 'no key, no token');
  assert.equal(await cardPageOpen({}, tok, DECK), null);
});

test('page: the answer buttons only for a valid token; private, and allowed to post back to its own origin', async () => {
  const d = { cards: [{ point: 'p', html: '<div>card</div>', name: 'Fictional Person', handle: 'fictional' }] };
  const plain = deckPage(d, DECK);
  const ph = await plain.text();
  assert.ok(!ph.includes('class="ans"'));
  assert.match(plain.headers.get('cache-control'), /public/);
  assert.ok(!/connect-src/.test(plain.headers.get('content-security-policy')));
  const withAns = deckPage(d, DECK, { ans: { zh: true } });
  const ah = await withAns.text();
  for (const l of ['想认识', '稍后', '不了']) assert.ok(ah.includes(`>${l}</button>`), l);
  assert.ok(ah.includes('data-a="yes"') && ah.includes('data-a="later"') && ah.includes('data-a="no"'));
  assert.equal(withAns.headers.get('cache-control'), 'private, no-store');
  assert.match(withAns.headers.get('content-security-policy'), /connect-src 'self'/);
  assert.match(ah, /<script nonce="[0-9a-f]+">\(\(\)=>\{const b=document\.querySelector\("\.ans"\)/);
  assert.ok(!ah.includes(CONTACT));
  // the render used for screenshots never has them
  const rendered = await deckPage(d, DECK, { render: true, ans: { zh: true } }).text();
  assert.ok(!rendered.includes('class="ans"'));
});

function answerHarness({ deck = true, hourlyOk = true, fail = false } = {}) {
  const calls = [];
  const stubs = {
    hourly: async () => hourlyOk,
    doStub: (ns, name) => ({ cardTapOut: async (contact, tap, said) => { if (fail) throw new Error('down'); calls.push({ name, contact, tap, said }); return `answered ${tap.match} ${tap.act}`; } }),
    json: (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } }),
  };
  const e = { ...env, CONTACT: {}, RL: { get: async (k) => (deck && k === `deck:${DECK}` ? '{}' : null) } };
  const post = (body) => deckAnswer(new Request(`https://relay.and.bot/d/${DECK}/answer`, { method: 'POST', body: JSON.stringify(body) }), e, DECK, stubs);
  return { e, calls, post };
}

test('page tap: a valid token answers that card on its viewer\'s own thread (cardTap), nothing else does', async () => {
  const { e, calls, post } = answerHarness();
  const tok = await cardPageSeal(e, { contact: CONTACT, match: 'e-card1', deck: DECK, zh: true });
  const r = await post({ a: tok, act: 'yes' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, text: 'answered e-card1 yes' });
  assert.deepEqual(calls, [{ name: `${CONTACT}|enam`, contact: CONTACT, tap: { match: 'e-card1', act: 'yes' }, said: '想认识' }]);
  // later / no reach the same card
  await post({ a: tok, act: 'later' }); await post({ a: tok, act: 'no' });
  assert.deepEqual(calls.slice(1).map((c) => [c.tap.match, c.tap.act]), [['e-card1', 'later'], ['e-card1', 'no']]);
  // no token, a forged one, one for another deck, or an unknown act: nothing answered
  const other = await cardPageSeal(e, { contact: CONTACT, match: 'e-card1', deck: 'abcdef0123456780', zh: true });
  for (const [b, s] of [[{ act: 'yes' }, 403], [{ a: 'A'.repeat(80), act: 'yes' }, 403], [{ a: other, act: 'yes' }, 403], [{ a: tok, act: 'maybe' }, 400]]) {
    const x = await post(b);
    assert.equal(x.status, s, JSON.stringify(b).slice(0, 40));
    assert.equal((await x.json()).ok, false);
  }
  assert.equal(calls.length, 3);
});

test('page tap: a deck this relay lacks is 404 (the site then asks the test environment); limits and failures say so', async () => {
  const a = answerHarness({ deck: false });
  const tok = await cardPageSeal(a.e, { contact: CONTACT, match: 'e1', deck: DECK });
  assert.equal((await a.post({ a: tok, act: 'yes' })).status, 404);
  assert.equal(a.calls.length, 0);
  const b = answerHarness({ hourlyOk: false });
  assert.equal((await b.post({ a: await cardPageSeal(b.e, { contact: CONTACT, match: 'e1', deck: DECK }), act: 'yes' })).status, 429);
  const c = answerHarness({ fail: true });
  assert.equal((await c.post({ a: await cardPageSeal(c.e, { contact: CONTACT, match: 'e1', deck: DECK }), act: 'yes' })).status, 502);
  // aie.and.bot: the tap's body read once, so a test-environment card's tap goes on there after production's 404
  assert.match(site, /const post = req\.method === "POST" && \/\^\\\/d\\\/\[a-f0-9\]\{10,24\}\\\/answer\$\/\.test\(u\.pathname\);/);
  assert.match(site, /if \(r\.status !== 404 \|\| !env\.STAGING \|\| !\(req\.method === "GET" \|\| post\)\) return r;/);
});

test('WeChat: the 图文链接 fallback carries the sealed token for its one viewer', () => {
  assert.match(src, /tok = ks\[0\] \? await cardPageSeal\(this\.env, \{ contact, match: opt\.id, deck: ks\[0\]\.deck, zh: czh \}\)/);
  assert.match(src, /url: ks\[0\] \? `https:\/\/aie\.and\.bot\/d\/\$\{ks\[0\]\.deck\}\$\{tok \? `\?a=\$\{tok\}` : ""\}` : ""/);
  // the thread's method the page runs is the chat tap's own
  assert.match(src, /async cardTapOut\(contact, tap, said = ""\) \{ return this\.out\(\(await this\.cardTap\(contact, tap, said\)\)\.join\("\\n\\n"\)\); \}/);
});

test('DingTalk: a request card is one action card with its four answers, each button\'s words kept for that request', async () => {
  const head = '有人想认识你：Fictional Tester（Example Lab）\n「想聊聊评测」';
  const b = dingtalkKnockOpts(head, 'pk-a|pk-b', true);
  assert.equal(b.btns.length, 4);
  assert.deepEqual(b.btns.map((x) => x.title), ['接收 TA 的消息', '把我的联系方式发给 TA', '以后再说', '不了（TA 不会知道）']);
  const words = Object.keys(b.taps);
  assert.equal(words.length, 4);
  words.forEach((w, i) => {
    assert.deepEqual(b.taps[w], { knock: 'pk-a|pk-b', n: i + 1 });
    assert.ok(w.includes('Fictional Tester'), w);
    assert.equal(b.btns[i].actionURL, `dtmd://dingtalkclient/sendMessage?content=${encodeURIComponent(w)}`);
  });
  assert.ok(b.text.includes('Fictional Tester') && b.text.includes('  \n'), 'markdown line breaks');
  // another request with the same words: told apart by its tag, never answering the first one
  const b2 = dingtalkKnockOpts(head, 'pk-c|pk-b', true, b.taps);
  for (const w of Object.keys(b2.taps)) { assert.ok(!(w in b.taps), w); assert.equal(b2.taps[w].knock, 'pk-c|pk-b'); }
  // the same request sent again keeps its words
  assert.deepEqual(Object.keys(dingtalkKnockOpts(head, 'pk-a|pk-b', true, b.taps).taps), words);
  const en = dingtalkKnockOpts('Someone would like to meet you: Fictional Tester', 'p1', false);
  assert.deepEqual(Object.values(en.taps).map((x) => x.n), [1, 2, 3, 4]);
  assert.ok(Object.keys(en.taps)[0].startsWith('1 Take their messages: Fictional Tester'));
});

test('DingTalk: kept words are the newest 60, a card\'s own replace its older ones; a tap on them focuses that request', async () => {
  const store = new Map();
  const st = { get: async (k) => store.get(k), put: async (k, v) => store.set(k, v) };
  for (let i = 0; i < 20; i++) await dtTapsPut(st, dingtalkKnockOpts(`有人想认识你：Person ${i}`, `p${i}`, true).taps);
  const kept = store.get('dt:taps');
  assert.equal(Object.keys(kept).length, 60);
  assert.ok(Object.values(kept).every((v) => v.at > 0));
  assert.ok(Object.values(kept).some((v) => v.knock === 'p19') && !Object.values(kept).some((v) => v.knock === 'p0'));
  // the thread: a DingTalk message whose exact words are a request's button is that request's number
  assert.match(src, /const kt = m\.im\.knockTap \|\| \(tap\?\.knock \? \{ pair: tap\.knock, n: tap\.n \} : null\);/);
  assert.match(src, /if \(!await this\.connFocus\(String\(kt\.pair\)\)\)/);
  assert.match(src, /m = \{ \.\.\.m, text: String\(kt\.n\) \};/);
  // delivery: request cards on DingTalk go as the action card, text only when it is refused
  const del = cut('const kc = pend?.kind === "knock" && pend.pair ? text.lastIndexOf("\\n\\n") : -1;\n        if (kc > 0) {\n          const to', 'await dingtalkPush(this.env, me.chat, this.out(text), undefined, me.app || ""); return "dingtalk";');
  assert.match(del, /dingtalkKnockOpts\(this\.out\(text\.slice\(0, kc\)\), pend\.pair, czh/);
  assert.match(del, /"actionCard"/);
  assert.match(del, /if \(sent\) \{ await dtTapsPut\(this\.ctx\.storage, b\.taps\); return "dingtalk"; \}/);
});
