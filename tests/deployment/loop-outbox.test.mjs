import test from 'node:test';
import assert from 'node:assert/strict';
import { loopOutbox, whatsappOutbox, loopRich, LOOP_SEND } from '../../relink-relay/live/instant/loop.js';
import { imMarkup } from '../../relink-relay/live/instant/text.js';
import { handlesSet } from '../../relink-relay/live/handles.js';

// One turn's parts on iMessage, from the sender's own module: the requests LoopMessage receives. Fictional contact;
// LoopMessage is a local stand-in.
const DECK = 'abcdef0123456789';
const PROGRAMME = /^\[\[img:\/(program\/(?:en|zh))\/([a-z0-9-]{2,80}\.jpg)\]\]\s*([\s\S]*)$/;
const im = { kind: 'loop', chat: '+15550100001' };

function fixture(t, answer = () => Response.json({ message_id: 'loop-fixture-1' })) {
  const requests = [], kept = [];
  const env = { LOOP_API_KEY: 'fixture-key', LOOP_SENDER: 'fixture-sender' };
  t.mock.method(globalThis, 'fetch', async (address, options) => {
    assert.equal(address, LOOP_SEND);
    assert.equal(options.headers.Authorization, 'fixture-key');
    requests.push(JSON.parse(options.body));
    return answer(requests.length);
  });
  const format = {
    programImage: PROGRAMME,
    programUrl: (m) => `https://pictures.fixture.test/${m[1]}/${m[2]}`,
    turnText: (parts) => parts.map((x) => String(x).trim()).filter((x) => x && !x.startsWith('[[img:')).join('\n\n'),
    markup: (text) => String(text).replace(/\*\*([^*\n]+)\*\*/g, '*$1*'),
    urlSpace: (text) => text,
    keep: async (_env, id, body) => { kept.push({ id, body }); },
  };
  return { env, requests, kept, format };
}

test('words with pictures wait for the end: one message, its paragraphs apart, the pictures attached', async (t) => {
  const { env, requests, kept, format } = fixture(t);
  const said = [];
  const box = loopOutbox(env, im, (id, parts) => said.push({ id, parts }), format);
  await box.part('**Two people** for you.');
  await box.part(`[[img:/api/d/${DECK}/c0.jpg]] In their own words`);
  await box.part('[[img:/program/en/opening-talk.jpg]] Opening talk, Hall A');
  await box.flush();
  assert.deepEqual(requests, [{
    contact: im.chat,
    text: '*Two people* for you.\n\nIn their own words\n\nOpening talk, Hall A',
    attachments: [`https://aie.and.bot/d/${DECK}/${DECK}-c0.jpg`, 'https://pictures.fixture.test/program/en/opening-talk.jpg'],
    sender: 'fixture-sender',
  }]);
  // the id of what went out is kept with the parts it carried: the words, then each card's own part
  assert.deepEqual(said, [{ id: 'loop-fixture-1', parts: [requests[0].text, `[[img:/api/d/${DECK}/c0.jpg]] In their own words`] }]);
  assert.equal(kept[0].id, 'loop-fixture-1');
});

test('a paragraph alone for a moment goes out before the turn ends, and is not sent again', async (t) => {
  const { env, requests, format } = fixture(t);
  const box = loopOutbox(env, im, null, format);
  await box.part('Reading it now.');
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.deepEqual(requests.map((r) => r.text), ['Reading it now.']);
  await box.part('Here is the answer.');
  await box.flush();
  assert.deepEqual(requests.map((r) => r.text), ['Reading it now.', 'Here is the answer.']);
});

test('the opening\'s posters go with the last message, under their subject', async (t) => {
  const { env, requests, format } = fixture(t);
  const box = loopOutbox(env, im, null, format);
  box.attach(['https://pictures.fixture.test/posters/en/welcome.jpg'], 'A network at the conference');
  await box.part('Welcome.');
  await box.flush();
  assert.deepEqual(requests, [{ contact: im.chat, text: 'Welcome.', attachments: ['https://pictures.fixture.test/posters/en/welcome.jpg'], subject: 'A network at the conference', sender: 'fixture-sender' }]);
});

test('a kind this app does not show is left to the entry\'s text rule; nothing to say sends nothing', async (t) => {
  const { env, requests, format } = fixture(t);
  const box = loopOutbox(env, im, null, format);
  await box.part('[[img:/api/p/0123456789abcdef.jpg]]');
  await box.part('  ');
  await box.flush();
  assert.equal(requests.length, 0);
});

test('rich text: a tilde cannot strike through, two links show no preview', async (t) => {
  const { env, requests, format } = fixture(t);
  await loopRich(env, im, '1~2 days: https://one.fixture.test/a and https://two.fixture.test/b', [], null, format);
  assert.equal(requests[0].text, '1∼2 days: https://one.fixture.test/a and https://two.fixture.test/b');
  assert.equal(requests[0].preview, false);
});

test('a link the rich-text marks would cut: the message goes plain, on the channel, without its subject', async (t) => {
  const { env, requests, format } = fixture(t);
  // (the link on its own line, ending the message: its card may come, im-reply-format.test.mjs)
  await loopRich(env, { ...im, channel: 'imessage' }, '*Notes*\nhttps://one.fixture.test/a_b', [], 'A subject', format);
  assert.deepEqual(requests, [{ contact: im.chat, text: 'Notes\nhttps://one.fixture.test/a_b', channel: 'imessage', sender: 'fixture-sender' }]);
});

test('a busy or failing LoopMessage is tried again; a refusal is final; its id is kept once it lands', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const first = fixture(t, (n) => n < 3 ? new Response('busy', { status: n === 1 ? 429 : 503 }) : Response.json({ message_id: 'loop-fixture-3' }));
  const going = loopRich(first.env, im, 'Hello', [], null, first.format);
  for (const wait of [1500, 3000]) { await settle(); await settle(); t.mock.timers.tick(wait); }
  assert.equal(await going, 'loop-fixture-3');
  assert.equal(first.requests.length, 3);
  assert.deepEqual(first.kept.map((k) => k.id), ['loop-fixture-3']);

  const refused = fixture(t, () => new Response('bad contact', { status: 400 }));
  await assert.rejects(loopRich(refused.env, im, 'Hello', [], null, refused.format), /loop send 400 bad contact/);
  assert.equal(refused.requests.length, 1);
  assert.equal(refused.kept.length, 0);
});

test('a renamed bot is written by the name it goes by now', async (t) => {
  const { env, requests, format } = fixture(t);
  handlesSet({ shown: { tester: 'mingke' }, byShown: { mingke: 'tester' } });
  try {
    await loopRich(env, im, 'Ask @tester about it.', [], null, format);
    assert.equal(requests[0].text, 'Ask @mingke about it.');
  } finally { handlesSet({}); }
});

test('without the key nothing is tried', async (t) => {
  const { requests, format } = fixture(t);
  await assert.rejects(loopRich({}, im, 'Hello', [], null, format), /loop unavailable/);
  assert.equal(requests.length, 0);
});

// ---------- a person's photo (IM_PHOTO) and WhatsApp's own sender (WA_OUTBOX), 11-27 ----------
const photoUrl = (token) => `https://photos.fixture.test/p/${token}.jpg`;

test('iMessage: with the photo address a photo goes as a picture with the words; without it, as before, nothing', async (t) => {
  const { env, requests, format } = fixture(t);
  const box = loopOutbox(env, im, null, { ...format, photoUrl });
  await box.part('Here she is.');
  await box.part('[[img:/api/p/0123456789abcdef.jpg]]');
  await box.flush();
  assert.deepEqual(requests.map((r) => [r.text, r.attachments]), [['Here she is.', ['https://photos.fixture.test/p/0123456789abcdef.jpg']]]);
});

test('WhatsApp: the words of a moment as one message in WhatsApp\'s marks, each picture its own message in its place', async (t) => {
  const wa = { kind: 'loop', chat: '+15550100002', channel: 'whatsapp' };
  const { env, requests, format } = fixture(t);
  const said = [];
  const box = whatsappOutbox(env, wa, (id, parts) => said.push(parts), { ...format, markup: imMarkup, urlSpace: (x) => x.replace(/(https?:\/\/\S+?)(?=[一-鿿])/g, '$1 '), photoUrl });
  await box.part('Two for you, **both** at the conference:');
  await box.part('One works on evaluation.');
  await box.part(`[[img:/api/d/${DECK}/c0.jpg]] In their own words`);
  await box.part(`[[img:/api/d/${DECK}/c1.jpg]]`);
  await box.part('More at https://one.fixture.test/a还有这个');
  await box.part('[[img:/api/p/0123456789abcdef.jpg]]');
  await box.flush();
  assert.deepEqual(requests.map((r) => [r.text ?? '', r.attachments ?? [], r.channel ?? null]), [
    ['Two for you, *both* at the conference:\n\nOne works on evaluation.', [], null],
    ['In their own words', [`https://aie.and.bot/d/${DECK}/${DECK}-c0.jpg`], null],
    ['', [`https://aie.and.bot/d/${DECK}/${DECK}-c1.jpg`], null],
    ['More at https://one.fixture.test/a 还有这个', [], null],
    ['', ['https://photos.fixture.test/p/0123456789abcdef.jpg'], null],
  ]);
  // each message is kept with the parts it carried, for replies on it
  assert.deepEqual(said[1], [`[[img:/api/d/${DECK}/c0.jpg]] In their own words`]);
});

test('WhatsApp: a paragraph alone for a moment goes before the rest; a failed send is tried again and the rest still goes', async (t) => {
  const wa = { kind: 'loop', chat: '+15550100002', channel: 'whatsapp' };
  const { env, requests, format } = fixture(t, (n) => n === 2 ? new Response('busy', { status: 503 }) : Response.json({ message_id: `loop-fixture-${n}` }));
  const box = whatsappOutbox(env, wa, null, format);
  await box.part('Reading it now.');
  await new Promise((resolve) => setTimeout(resolve, 800));
  await box.part('Here is the answer.');
  await box.flush();
  assert.deepEqual(requests.map((r) => r.text), ['Reading it now.', 'Here is the answer.', 'Here is the answer.']);
});

test('WhatsApp: a photo without its address is left out, as before; nothing said sends nothing', async (t) => {
  const wa = { kind: 'loop', chat: '+15550100002', channel: 'whatsapp' };
  const { env, requests, format } = fixture(t);
  const box = whatsappOutbox(env, wa, null, format);
  await box.part('[[img:/api/p/0123456789abcdef.jpg]]');
  await box.part('  ');
  await box.flush();
  assert.equal(requests.length, 0);
});

test('both are on for everyone, staging and production (11-30)', async () => {
  const { readFileSync } = await import('node:fs');
  const conf = (f) => readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8');
  for (const name of ['IM_PHOTO', 'WA_OUTBOX']) {
    assert.match(conf('wrangler.staging.toml'), new RegExp(`^${name} = "on"$`, 'm'), name);
    assert.match(conf('wrangler.toml'), new RegExp(`^${name} = "on"$`, 'm'), name);
  }
});

test('WhatsApp preserves literal URL punctuation through markdown and plain fallback', async (t) => {
  const { env, requests, format } = fixture(t);
  const wa = whatsappOutbox(env, { ...im, channel: 'whatsapp' }, null, { ...format, markup: imMarkup });
  const links = ['https://fixture.example/~member', 'https://fixture.example/a*b*c', 'https://fixture.example/a**b**c?q=x_y'];
  await wa.part(`**Links** (${links.join(' ')}) 1~2 days`);
  await wa.flush();
  assert.equal(requests[0].text, `Links (${links.join(' ')}) 1∼2 days`);
  assert.equal(requests[0].channel, 'whatsapp');
});


test('Loop plain fallback strips paired link markup and retains literal final URL punctuation', async (t) => {
  const { env, requests, format } = fixture(t);
  const text = '**https://fixture.example/a_b**. __https://fixture.example/b~c__ https://fixture.example/c_*';
  const expected = 'https://fixture.example/a_b. https://fixture.example/b~c https://fixture.example/c_*';
  await loopRich(env, im, text, [], null, format);
  await loopRich(env, im, imMarkup(text), [], null, format);
  assert.deepEqual(requests.map(({ text }) => text), [expected, expected]);
  const escaped = String.raw`See \*https://fixture.example/literal*` + ' and `_raw_`';
  await loopRich(env, im, imMarkup(escaped), [], null, format);
  assert.equal(requests.at(-1).text, String.raw`See \*https://fixture.example/literal* and _raw_`);
});

// 11-30, the user on a timing report: a single paragraph accepted at 0.73 s held the person's queue 1.9 s more, and
// three 503s answered by 4.6 s were reported only at 9.1 s. The gap belongs before the next message, never after the last.
test('a lone paragraph ends the turn once it is accepted: no gap after the last message', async (t) => {
  const { env, requests, format } = fixture(t);
  const box = loopOutbox(env, im, null, format);
  const t0 = Date.now();
  await box.part('Only paragraph.');
  await new Promise((resolve) => setTimeout(resolve, 750));
  await box.flush();
  assert.deepEqual(requests.map((r) => r.text), ['Only paragraph.']);
  assert.ok(Date.now() - t0 < 1100, `flush took ${Date.now() - t0} ms`);
});

test('two paragraphs a moment apart still keep the gap between them', async (t) => {
  const { env, requests, format } = fixture(t);
  const at = [];
  t.mock.method(globalThis, 'fetch', async (_a, options) => { at.push(Date.now()); requests.push(JSON.parse(options.body)); return Response.json({ message_id: `m${at.length}` }); });
  const box = loopOutbox(env, im, null, format);
  await box.part('First.');
  await new Promise((resolve) => setTimeout(resolve, 800));
  await box.part('Second.');
  await box.flush();
  assert.deepEqual(requests.map((r) => r.text), ['First.', 'Second.']);
  assert.ok(at[1] - at[0] >= 1150, `gap ${at[1] - at[0]} ms`);
});

test('after the last failed try the error comes at once, not after another wait', async (t) => {
  const { env, format } = fixture(t, () => new Response('busy', { status: 503 }));
  const t0 = Date.now();
  await assert.rejects(loopRich(env, im, 'hello', [], null, format), /loop send failed/);
  const ms = Date.now() - t0;
  // waits 1.5 s and 3 s between the three tries, none after the third
  assert.ok(ms >= 4400 && ms < 5500, `took ${ms} ms`);
});
