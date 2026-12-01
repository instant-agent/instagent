import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERMS, aboutService, aboutOther, drinkFacts } from '../../relink-relay/live/service-info.js';
import { nodeConf } from '../../relink-relay/live/node-config.js';
import { VOUCHER_NAME, VOUCHER_WHEN } from '../../relink-relay/live/voucher.js';

// 11-06, the user: the terms of use as a document the answer can call, and the drink code explained when asked
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const terms = readFileSync(new URL('../../andbot-join/site/join/terms.html', import.meta.url), 'utf8').replace(/<[^>]+>/g, '');

test('the harness has about_service, says when to call it, and runs it', () => {
  assert.match(src, /\|follow\|about_service\|transcript\|programme\)\$\/;/);
  assert.match(src, /- about_service \{topic\?: "drink" when it is about the drink code[^\n]*\(the service itself:/);
  assert.match(src, /Questions about this service itself \(how long it stays, after the event,[^\n]*about_service first/);
  assert.match(src, /case "about_service": \{\n[^]*?\n\s+const me = C\.me \? await connWho\(env, C\.contact, C\.me\)/);
  assert.match(src, /async vOf\(pk\) \{/);
});

test('the terms here say what terms.html says on the term and the data, in both languages', () => {
  assert.equal(TERMS.zh.length, 6); assert.equal(TERMS.en.length, 6);
  for (const k of ['72 小时内终止', '存储于 Cloudflare', '72 hours after the event closes', 'stored on Cloudflare']) {
    assert.ok(terms.includes(k), 'terms.html: ' + k);
    assert.ok([...TERMS.zh, ...TERMS.en].some((l) => l.includes(k)), 'TERMS: ' + k);
  }
});

test('about_service: the terms in their language, the drink code where and when the card says, and their own code', () => {
  const zh = aboutService(true, null), en = aboutService(false, { code: 'H4Q', state: 'used' });
  assert.match(zh, /服务期限：本服务于活动结束后 72 小时内终止/);
  assert.match(en, /Term: the service ends within 72 hours/);
  assert.ok(zh.includes(VOUCHER_NAME.en) && zh.includes(VOUCHER_WHEN.zh));
  assert.match(en, /Theirs: code H4Q, already redeemed/);
  assert.match(drinkFacts({}), /Theirs: none yet/);
  assert.doesNotMatch(drinkFacts(null), /Theirs/);
});

// 11-06, the user: the card comes once both said yes; the poster goes with the answer; the maker to meet
test('the drink code comes with a mutual yes, the poster goes with a drink answer, and the maker is offered', async () => {
  const { DRINK_POSTER, MAKER } = await import('../../relink-relay/live/service-info.js');
  const f = drinkFacts({});
  assert.match(f, /when two people both say yes to meeting each other/);
  assert.match(f, /A card offered or a request sent is not it yet/);
  for (const zh of [true, false]) {
    const m = DRINK_POSTER(zh).match(/^\[\[img:\/posters\/(zh|en)\/(drinks\.png)\]\]/);
    assert.ok(m, 'a poster marker');
    assert.ok(readFileSync(new URL(`../../relink-onepager/aie-site/site/posters/${m[1]}/${m[2]}`, import.meta.url)).length > 100000, 'the poster is on the site');
  }
  assert.match(src, /\.\.\.a\.topic === "drink" && drinkDay\(\) \? \{ show: DRINK_POSTER\(zh\) \} : \{\}/);
  assert.equal(MAKER.handle, 'yipeng');
  assert.match(aboutService(true, null), /knock \{to: "yipeng"\}/);
  assert.match(aboutService(true, null), /within 72 hours AFTER the event closes: until then they can still use it/);
});

// 11-06, the user: a Jev judgment of its own for these questions, with the question written out
test('Jev reads service questions: a clear reading names about_service with the question written out', async () => {
  const { SERVICE_ASK, SERVICE_CRITERIA, serviceLine } = await import('../../relink-relay/live/service-info.js');
  assert.deepEqual(Object.keys(SERVICE_CRITERIA), Object.keys(SERVICE_ASK));
  for (const k of ['drink_get', 'drink_missing', 'drink_use', 'duration', 'maker', 'terms', 'none']) assert.ok(SERVICE_ASK[k], k);
  const d = serviceLine({ drink_missing: 0.82, drink_get: 0.1, none: 0.08 });
  assert.equal(d.k, 'drink_missing');
  assert.match(d.line, /In plain words it asks: "I haven't got a drink code/);
  assert.match(d.line, /Call about_service \{topic: "drink"\} first/);
  assert.match(serviceLine({ duration: 0.9, none: 0.1 }).line, /Call about_service first/);
  assert.equal(serviceLine({ none: 0.9, duration: 0.1 }), null);
  assert.equal(serviceLine({ duration: 0.5, none: 0.4 }), null, 'unsure: nothing');
  assert.equal(serviceLine({ drink_get: 0.62, drink_use: 0.4 }), null, 'a near tie: nothing');
  assert.equal(serviceLine({}), null);
  assert.match(src, /this\.hService\(S, R, text\)\.catch/);
  assert.match(src, /if \(SV\?\.line\) S\.lines\.push\(SV\.line\);/);
  assert.match(src, /questions: \{ service: \{ type: "choice",[^\n]*criteria \} \} \}/);
  assert.match(src, /const criteria = aie \? SERVICE_CRITERIA :/);
  assert.match(src, /if \(this\.env\.JEV_SERVICE === "off"\) return null;/);
});

// 11-07, the user: "那个饮料码今天可以下线了不在卡片上加了"
test('after the drink day: no code on a card, and the answer says the codes are over', async () => {
  const { drinkFacts } = await import('../../relink-relay/live/service-info.js');
  assert.match(drinkFacts({ code: 'K7P', state: 'given' }, true), /for 11-06 only[^]*are over[^]*Theirs was K7P/);
  assert.doesNotMatch(drinkFacts(null, true), /Theirs/);
  const src = (await import('node:fs')).readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /const code = o\.dry \? "7K3" : !on \? null :/);
  assert.match(src, /var drinkDay = \(\) => DRINK_DAY === /);
});

// 11-28: a NeurIPS contact on WeChat asked what this is and was told AIE Shanghai's 72 hours and aie.and.bot/join/terms
test('what the network says about itself is the event\'s: only AIE Shanghai gets AIE Shanghai\'s', () => {
  assert.equal(nodeConf('aie-shanghai-2026').about, true);
  for (const n of ['sim-lab', 'some-new-event']) {
    const c = nodeConf(n), t = aboutOther(c);
    assert.equal(c.about, false, n);
    assert.doesNotMatch(t, /72|aie\.and\.bot|AIE|drink|yipeng|Yi Peng/i);
    assert.match(t, /not set out yet/);
  }
  // NeurIPS has its own (11-28): instagent, not for profit, not NeurIPS's, free for at least 3 months, nothing deleted at the end
  const nr = aboutOther(nodeConf('neurips-2026'));
  assert.match(nr, /^ABOUT THIS SERVICE at NeurIPS 2026/);
  for (const k of [/instagent, a community project of agent developers/, /for the authors and attendees of NeurIPS 2026/, /not for the conference/, /not operated for profit/, /not affiliated with NeurIPS/, /free for at least 3 months/, /kept when the conference ends/, /have it deleted at any time, during the conference or after/]) assert.match(nr, k);
  assert.doesNotMatch(nr, /72|aie\.and\.bot|AIE|drink|yipeng|Yi Peng|and\.bot/i);
  const own = aboutOther(nodeConf('some-new-event', { about: { text: 'Runs until Dec 20.', terms_url: 'https://x.example/terms' } }));
  assert.match(own, /Runs until Dec 20\./);
  assert.match(own, /https:\/\/x\.example\/terms/);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /if \(ac\.about !== true\) return \{ info: aboutOther\(ac\) \};/);
});

// 11-29: on NeurIPS a "没收到" sent while the cards were going out was read as "I got no drink card"
test('the drink code is a service question only where the event is AIE Shanghai', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /async function jevService\(env, lines, text, aie = true\) \{\n  const criteria = aie \? SERVICE_CRITERIA : Object\.fromEntries\(Object\.entries\(SERVICE_CRITERIA\)\.filter\(\(\[k\]\) => !\/\^drink_\/\.test\(k\)\)\);/);
  assert.match(src, /setting: !aie \? "the attendee network at a tech conference, chatting with one attendee" :/);
  assert.match(src, /criteria \} \} \}\), 4e3, "jev service"\);/);
  assert.match(src, /return jevService\(this\.env, R\.lines, text, nodeConf\(node, .*\)\.about === true\);/);
});
