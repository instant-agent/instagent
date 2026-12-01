import test from 'node:test';
import assert from 'node:assert/strict';
import { loopOutbox, loopRich, LOOP_SEND } from '../../relink-relay/live/instant/loop.js';
import { linkPreview, zhPunct, imSpeaker, speakerLine } from '../../relink-relay/live/instant/text.js';
import { sayBesideReceipts } from '../../relink-relay/live/instant/receipts.js';
import { turnSystem } from '../../relink-relay/live/context/person-prompts.js';

// 11-30, the iPhone test of iMessage on staging (neurips-mobile-test-1130.md O1/O11/O2/O15/O12/O13/B5): what LoopMessage
// receives for a reply, from the sender's own module. Fictional contact and people; LoopMessage is a local stand-in.
const im = { kind: 'loop', chat: '+15550100002' };
function fixture(t, extra = {}) {
  const requests = [];
  const env = { LOOP_API_KEY: 'fixture-key' };
  t.mock.method(globalThis, 'fetch', async (address, options) => {
    assert.equal(address, LOOP_SEND);
    requests.push(JSON.parse(options.body));
    return Response.json({ message_id: `loop-fixture-${requests.length}` });
  });
  const format = {
    programImage: /^\[\[img:\/(program\/(?:en|zh))\/([a-z0-9-]{2,80}\.jpg)\]\]\s*([\s\S]*)$/,
    programUrl: (m) => `https://pictures.fixture.test/${m[1]}/${m[2]}`,
    turnText: (parts) => parts.map((x) => String(x).trim()).filter(Boolean).join('\n\n'),
    markup: (text) => text,
    urlSpace: (text) => text,
    keep: async () => {},
    ...extra,
  };
  return { env, requests, format };
}

test('a link inside a sentence goes as text, so iMessage does not cut the sentence around its card (O1, O11)', async (t) => {
  const { env, requests, format } = fixture(t);
  // the WiFi answer: words after the link
  await loopRich(env, im, '具体账号密码要等官方公布，可以留意 https://neurips.fixture.test/2026 官网。', [], null, format);
  // the RLHF oral answer: the link ends a line, the next paragraph follows
  await loopRich(env, im, '悉尼时间（AEDT），Parkside 1，https://neurips.fixture.test/session/1\n\n库里的 RLHF 论文都是 poster，不是 oral。', [], null, format);
  // a label then the link, ending the message: the card may come, as its own bubble after the words
  await loopRich(env, im, '你的个人页：\nhttps://member.fixture.test', [], null, format);
  assert.deepEqual(requests.map((r) => r.preview), [false, false, undefined]);
  assert.equal(linkPreview('详见 https://member.fixture.test'), false, 'a sentence that would end on its card keeps the link as text');
  assert.equal(linkPreview('Your page: https://member.fixture.test'), true);
  assert.equal(linkPreview('no link at all'), true);
});

test('Chinese replies go out with full-width punctuation; links, code and English stay as written (O2, O15)', async (t) => {
  const { env, requests, format } = fixture(t);
  await loopRich(env, im, '找我啥事?', [], null, format);
  await loopRich(env, im, 'Lin Zhou 在做 RAG, 也在做 agent.\n\n详见 https://paper.fixture.test/a?x=1,2 好的', [], null, format);
  assert.equal(requests[0].text, '找我啥事？');
  assert.equal(requests[1].text, 'Lin Zhou 在做 RAG，也在做 agent。\n\n详见 https://paper.fixture.test/a?x=1,2 好的');
  assert.equal(zhPunct('Talk to 林舟, she works on RAG.'), 'Talk to 林舟, she works on RAG.', 'an English sentence with a Chinese name');
  assert.equal(zhPunct('`a,b` 是代码, 对吧?'), '`a,b` 是代码，对吧？');
  assert.equal(zhPunct('价格 3.5 亿, 比如 e.g. 这样'), '价格 3.5 亿，比如 e.g. 这样');
  assert.equal(zhPunct('Orals: Alignment, Auditing (Hall A)'), 'Orals: Alignment, Auditing (Hall A)');
});

test('whose bot answers is said in words in the chat app, not as a bare @handle (O12, O13)', async (t) => {
  const label = (h, zh) => h === 'fixture-agenda' ? speakerLine({ handle: h, preset: { name: 'Fixture 2026 Agenda', mode: 'agenda' } }, zh)
    : h === 'linzhou' ? speakerLine({ handle: h, name: 'Lin Zhou' }, zh) : null;
  const { env, requests, format } = fixture(t, { speaker: label });
  const box = loopOutbox(env, im, null, format);
  await box.part('@fixture-agenda\n库里没有明确标注讲 RLHF 的 oral。');
  await box.part('@linzhou\n我最近在做 multimodal code intelligence。');
  await box.part('@someone-else\n没有这个人。');
  await box.flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].text, '议程助手：\n库里没有明确标注讲 RLHF 的 oral。\n\nLin Zhou 的 bot（@linzhou）：\n我最近在做 multimodal code intelligence。\n\n@someone-else\n没有这个人。');
  // in English, and a reply of several paragraphs keeps its later lines as they are
  assert.equal(imSpeaker('@linzhou\nI work on code.\n@other is a friend.', label), "Lin Zhou's bot (@linzhou):\nI work on code.\n@other is a friend.");
  assert.equal(imSpeaker('@fixture-agenda\nNothing listed.', label), 'Fixture 2026 Agenda:\nNothing listed.');
  // without a speaker rule (the web page reads the @handle line), the part is as written
  const plain = fixture(t);
  await loopRich(plain.env, im, '@linzhou\n我在做 RAG。', [], null, plain.format);
  assert.equal(plain.requests[0].text, '@linzhou\n我在做 RAG。');
});

test('a bot answering in a chat app is told to keep it short; the web chat keeps the long answer (O13)', () => {
  const sys = (markup) => turnSystem('SELF', [], 'chat', { markup }, '', '')('');
  assert.match(sys(true), /Keep it short: the answer in two or three sentences/);
  assert.doesNotMatch(sys(true), /A long answer is fine/);
  assert.match(sys(false), /A long answer is fine/);
});

test('one action, one receipt: what the model wrote beside a request that showed its own receipt does not go out (B5)', () => {
  const acts = (t) => /^(knock|tell|share_contact|withdraw)$/.test(t);
  const receipt = '已经留给 Lin Zhou：「找我啥事」。TA 接收之前的留言已经用完了。';
  // the knock showed its receipt; the line the model wrote before seeing it is dropped
  assert.equal(sayBesideReceipts('这条已经留给 @linzhou 了，TA 接收之前只能留这一句。', [{ tool: 'knock' }], [{ tool: 'knock', shown_to_them: receipt }], acts), '');
  // a call that came back with something to read keeps the line (the model writes after reading it)
  assert.equal(sayBesideReceipts('好的', [{ tool: 'knock' }], [{ tool: 'knock', result: 'not sent: no such person' }], acts), '好的');
  // a shown result of a tool that only shows (a welcome, a status) keeps the line
  assert.equal(sayBesideReceipts('WiFi 见上面。', [{ tool: 'welcome' }], [{ tool: 'welcome', shown_to_them: 'WiFi: …' }], acts), 'WiFi 见上面。');
  assert.equal(sayBesideReceipts('', [{ tool: 'knock' }], [{ tool: 'knock', shown_to_them: receipt }], acts), '');
});
