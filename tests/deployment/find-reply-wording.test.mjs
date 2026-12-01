// 11-30, the WhatsApp/iMessage walk on staging: (a) an iMessage find reply opened with "另有 26 位资料不足以判断", a count the
// picker prompt had asked it to give; (b) on WhatsApp "还有 2 位也相关" arrived before the card pictures, since the sender
// sent each message without waiting for the one before it to land
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoveryFixture } from './support/discovery.mjs';
import { whatsappOutbox, LOOP_SEND } from '../../relink-relay/live/instant/loop.js';

test('the picker is never given how many people were checked, left out or could not be told', async () => {
  const people = Array.from({ length: 6 }, (_, i) => ({ handle: 'p' + i, city: 'Sydney', vec: [1] }));
  const { search, prompts } = discoveryFixture(people, { llmJSON: async (_, messages) => {
    const handles = [...messages[1].content.matchAll(/^@(\S+) /gm)].map((m) => m[1]);
    return { people: handles.map((handle, i) => ({ handle, v: [i === 0 ? 'yes' : i < 4 ? 'unknown' : 'no'] })) };
  } });
  const result = await search({ query: 'systems', flags: { filters: { city: 'Sydney', seniority: 'lead' } } });
  assert.equal(result.outcome.cannot_tell, 3);
  const picker = prompts.map((m) => m[1].content).find((c) => c.includes('Conditions, already checked'));
  assert.ok(picker);
  assert.match(picker, /Never give a count of people checked, left out or who could not be told/);
  assert.doesNotMatch(picker, /\b3 more\b|\bof 6\b|could not be told from what is written|whose details do not say/);
});

function waFixture(t) {
  const order = [];
  let n = 0;
  t.mock.method(globalThis, 'fetch', async (address, options) => {
    assert.equal(address, LOOP_SEND);
    const b = JSON.parse(options.body);
    order.push(`sent:${b.attachments ? 'pic' : b.text}`);
    return Response.json({ message_id: `m${++n}` });
  });
  const format = {
    programImage: null, programUrl: () => '', urlSpace: (x) => x, markup: (x) => x, keep: async () => {},
    turnText: (parts) => parts.map((x) => String(x).trim()).filter((x) => x && !x.startsWith('[[img:')).join('\n\n'),
    // a picture lands slowly
    landed: async (id) => { order.push(`wait:${id}`); await new Promise((r) => setTimeout(r, 60)); order.push(`landed:${id}`); },
  };
  return { order, box: whatsappOutbox({ LOOP_API_KEY: 'k' }, { kind: 'loop', chat: '+15550100003', channel: 'whatsapp' }, null, format) };
}

test('WhatsApp: the pictures go back to back; words after them wait for the last one to land', async (t) => {
  const { order, box } = waFixture(t);
  await box.part('[[img:/api/d/abcdef0123456789/c0.jpg]]');
  await box.part('[[img:/api/d/abcdef0123456789/c1.jpg]]');
  await box.part('[[img:/api/d/abcdef0123456789/c2.jpg]]');
  await box.part('还有 2 位也相关，想看就说一声。');
  await box.flush();
  assert.deepEqual(order, ['sent:pic', 'sent:pic', 'sent:pic', 'wait:m3', 'landed:m3', 'sent:还有 2 位也相关，想看就说一声。']);
});

test('WhatsApp: words before the pictures and words after words never wait', async (t) => {
  const { order, box } = waFixture(t);
  await box.part('Two for you:');
  await new Promise((r) => setTimeout(r, 800));
  await box.part('[[img:/api/d/abcdef0123456789/c0.jpg]]');
  await box.part('One more line.');
  await new Promise((r) => setTimeout(r, 800));
  await box.part('And another.');
  await box.flush();
  assert.deepEqual(order, ['sent:Two for you:', 'sent:pic', 'wait:m2', 'landed:m2', 'sent:One more line.', 'sent:And another.']);
});

test('the thread hands WhatsApp its delivery wait, as its own ordered sends use', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('whatsappOutbox(this.env, m.im, mk, { photos, landed: (id) => this.waitAck(id, 2e4), speaker: this.imWho() })'));
  assert.ok(src.includes('...o.landed ? { landed: o.landed } : {}'));
});
