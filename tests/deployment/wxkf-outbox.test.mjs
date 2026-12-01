import test from 'node:test';
import assert from 'node:assert/strict';
import { wxkfOutbox } from '../../relink-relay/live/instant/wxkf-outbox.js';
import { wxkfSendMsg, wxkfCut } from '../../relink-relay/live/instant/wxkf.js';
import { localWxkf } from './support/wxkf.mjs';

// One turn's parts on WeChat customer service, from the sender's own module: what is sent, in which order, inside the
// window. Fictional people; WeChat's API is the local fixture.
const DECK = 'abcdef0123456789';
const PROGRAMME = /^\[\[img:\/(program\/(?:en|zh))\/([a-z0-9-]{2,80}\.jpg)\]\]\s*([\s\S]*)$/;
const format = {
  programImage: PROGRAMME,
  programUrl: (m) => `https://pictures.fixture.test/${m[1]}/${m[2]}`,
  turnText: (parts) => parts.map((x) => String(x).trim()).filter(Boolean).join('\n\n'),
  // the link message as the entry builds it
  link: (env, chat, c, mediaId) => wxkfSendMsg(env, chat, 'link', { title: wxkfCut(c.title, 128), desc: wxkfCut(c.desc || '', 512), url: c.url, thumb_media_id: mediaId }),
};
const sent = (calls) => calls.filter((c) => c.path === 'kf/send_msg').map((c) => c.body);
const open = (data, who, used = 0) => data.set('wxkf:q:' + who, JSON.stringify({ n: used, at: Date.now() }));
const people = (data) => {
  data.set(`deck:${DECK}`, JSON.stringify({ handle: '', cards: [{ handle: 'mira-test', name: 'Mira Test', point: 'Builds evaluation tools' }] }));
  data.set(`deckimg:${DECK}:c0:jpg`, new Uint8Array([1, 2, 3]).buffer);
};
const fixture = (t) => localWxkf(t, ({ path }) => path === 'media/upload' ? { media_id: 'media-fixture' } : {});

test('the paragraphs of a turn go as one text message when they come together', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('First paragraph.');
  await box.part('Second paragraph.');
  await box.flush();
  assert.deepEqual(sent(calls).map((b) => [b.msgtype, b.text?.content]), [['text', 'First paragraph.\n\nSecond paragraph.']]);
});

test('the first words go by themselves after 1.5 s alone; the rest follows at the end', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('Reading it now.');
  t.mock.timers.tick(1500);
  await box.part('Here is the answer.');
  await box.flush();
  assert.deepEqual(sent(calls).map((b) => b.text?.content), ['Reading it now.', 'Here is the answer.']);
});

test('a person card with room in the window: the words, the picture, then its own menu', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  people(data);
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('这位可能适合你。');
  await box.part(`[[img:/api/d/${DECK}/c0.jpg]]`);
  await box.flush();
  const out = sent(calls);
  assert.deepEqual(out.map((b) => b.msgtype), ['text', 'image', 'msgmenu']);
  assert.equal(out[1].image.media_id, 'media-fixture');
  assert.match(out[2].msgmenu.head_content, /^Mira Test（@mira-test）/);
  assert.deepEqual(out[2].msgmenu.list.map((x) => [x.click.id, x.click.content]), [['n|mira-test', '想认识 TA']]);
});

test('one place left for the card: it goes as one link with its picture as the thumbnail', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who, 2);
  people(data);
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('Someone for you.');
  await box.part(`[[img:/api/d/${DECK}/c0.jpg]]`);
  await box.flush();
  const out = sent(calls);
  assert.deepEqual(out.map((b) => b.msgtype), ['text', 'link']);
  assert.deepEqual(out[1].link, { title: 'Mira Test（@mira-test）', desc: 'Builds evaluation tools', url: `https://aie.and.bot/d/${DECK}`, thumb_media_id: 'media-fixture' });
});

test('no place left for the card: the text carries the deck link and no picture is uploaded', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who, 3);
  people(data);
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('Someone for you.');
  await box.part(`[[img:/api/d/${DECK}/c0.jpg]]`);
  await box.part(`[[img:/api/d/${DECK}/c0.jpg]]`);
  await box.flush();
  assert.deepEqual(sent(calls).map((b) => [b.msgtype, b.text.content]), [['text', `Someone for you.\n\nhttps://aie.and.bot/d/${DECK}`]]);
  assert.equal(calls.filter((c) => c.path === 'media/upload').length, 0);
});

test('a photo goes as an image without a menu; a token nobody holds sends nothing', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  data.set('photo:tok:0123456789abcdef', 'mira-test');
  data.set('photo:mira-test', new Uint8Array([4, 5, 6]).buffer);
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('[[img:/api/p/0123456789abcdef.jpg]]');
  await box.part('[[img:/api/p/fedcba9876543210.jpg]]');
  await box.flush();
  assert.deepEqual(sent(calls).map((b) => b.msgtype), ['image']);
});

test('the step\'s options ride with the text as one menu, with what waits for them as its last item', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  const box = wxkfOutbox(env, { chat }, async () => 2, format);
  box.menu([['a|yes', '好的']]);
  await box.part('要继续吗？');
  await box.flush();
  const out = sent(calls);
  assert.deepEqual(out.map((b) => b.msgtype), ['msgmenu']);
  assert.equal(out[0].msgmenu.head_content, '要继续吗？');
  assert.deepEqual(out[0].msgmenu.list.map((x) => [x.click.id, x.click.content]), [['a|yes', '好的'], ['m|inbox', '待处理（2）']]);
});

test('a programme picture that cannot be fetched is left out; its line still goes', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  const real = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (address, options) => String(address).startsWith('https://pictures.fixture.test/') ? new Response('gone', { status: 404 }) : real(address, options));
  t.mock.method(console, 'error', () => {});
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('[[img:/program/en/opening-talk.jpg]] Opening talk, Hall A');
  await box.flush();
  assert.deepEqual(sent(calls).map((b) => [b.msgtype, b.text?.content]), [['text', 'Opening talk, Hall A']]);
});

test('nothing said and nothing to show sends nothing', async (t) => {
  const { env, data, calls, chat, who } = await fixture(t);
  open(data, who);
  const box = wxkfOutbox(env, { chat }, async () => 0, format);
  await box.part('   ');
  await box.flush();
  assert.equal(calls.length, 0);
});
