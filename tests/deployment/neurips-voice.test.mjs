import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { live } from './support/live-modules.mjs';

// 11-30, iPhone test at NeurIPS over iMessage (relink-relay-staging): B13 a screenshot with no caption was not read
// and answered in English; B14 "新会话" then "hi" was greeted in English with no word of NeurIPS; B6 a member's bot
// asked at NeurIPS spoke of AI Engineer Shanghai as "this time".
const { attachmentParts, attachmentType, sniffType, imageUnreadLine, MODEL_MAX_BYTES } = await live('instant/image-input.js');
const { eastAsianReaderLanguage, keptTurnLang, personalToolDisplay } = await live('instant/turn-lang.js');
const { turnSystem } = await live('context/person-prompts.js');

test('personal Agent prompt allows kanji and names in Japanese responses', () => {
  const prompt = turnSystem('Fixture Agent', '', '', { reads: 'Japanese' }, '', '')(false);
  assert.match(prompt, /Reads: Japanese\. Answer in this language[^\n]*names and talk titles may stay as written/);
  assert.doesNotMatch(prompt, /no Chinese characters at all/);
});

test('personal reader prefers the latest written language before history and browser locale', () => {
  const langOf = text => /[一-鿿]|Tell me/.test(text) ? 'zh-or-en' : null;
  const history = [{ from: 'user', text: '予定を確認して' }, { from: 'bot', text: '중요한 일정' }];
  assert.equal(eastAsianReaderLanguage('중요한 일정', history, 'ja-JP', langOf), 'Korean');
  assert.equal(eastAsianReaderLanguage('1', history, 'ko-KR', langOf), 'Japanese');
  assert.equal(eastAsianReaderLanguage('Tell me about the plan', history, 'ja-JP', langOf), null);
  assert.equal(eastAsianReaderLanguage('告诉我计划', history, 'ja-JP', langOf), null);
  assert.equal(eastAsianReaderLanguage('https://example.invalid/予定', [], 'ko-KR', langOf), 'Korean');
});

test('personal handle receipts preserve literals and fall back when translation fails', async () => {
  const receipt = { show: 'Your handle is @fixture.', info: 'The handle was saved.' };
  const korean = '제 이름을 바꿔 주세요';
  const translate = async messages => {
    assert.deepEqual(JSON.parse(messages[1].content), { languageSample: '제이름을바꿔주세요', displayText: receipt.show });
    return '사용자 이름은 @fixture 입니다.';
  };
  assert.deepEqual(await personalToolDisplay(receipt, 'set_handle', korean, translate), { ...receipt, show: '사용자 이름은 @fixture 입니다.' });
  assert.equal(await personalToolDisplay(receipt, 'set_handle', korean, async () => '사용자 이름은 @different 입니다.'), receipt);
  assert.equal(await personalToolDisplay(receipt, 'set_handle', korean, async () => '사용자 이름은 @fixture 입니다. [[welcome]]'), receipt);
  assert.equal(await personalToolDisplay(receipt, 'set_handle', korean, async () => { throw Error('unavailable'); }), receipt);
  assert.equal(await personalToolDisplay(receipt, 'set_handle', 'Set my handle', translate), receipt);
  assert.equal(await personalToolDisplay(receipt, 'show_waiting', korean, translate), receipt);
  const pictured = { ...receipt, pic: true };
  assert.equal(await personalToolDisplay(pictured, 'set_handle', korean, translate), pictured);
});
const { welcomeLineInfo } = await live('instant/entry-welcome.js');
const { nodeConf } = await live('node-config.js');

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 1, 2, 3]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3, 4, 5]);
const HEIC = Uint8Array.from([0, 0, 0, 24, ...Buffer.from('ftypheic'), 0, 0, 0, 0, ...Buffer.from('mif1heic')]);
const PDF = Uint8Array.from(Buffer.from('%PDF-1.7\n1 0 obj'));
const served = (bytes, type, status = 200) => async () => new Response(status === 200 ? bytes : 'gone', { status, headers: type ? { 'content-type': type } : {} });
// Images stand-in: whatever comes in goes out as the JPEG above, and what it was asked for is kept
const images = () => {
  const calls = [];
  return { calls, IMAGES: { input: (body) => ({ transform: (t) => ({ output: async (o) => { calls.push({ bytes: (await new Response(body).arrayBuffer()).byteLength, t, o }); return { response: () => new Response(JPEG) }; } }) }) } };
};

test('a screenshot whose link says nothing about its type is read as the picture its bytes show', async () => {
  assert.equal(sniffType(PNG), 'image/png');
  for (const header of ['application/octet-stream', 'binary/octet-stream', '']) {
    const parts = await attachmentParts(['https://cdn.example.test/a/x4'], {}, { fetchImpl: served(PNG, header) });
    assert.equal(parts.length, 1, header);
    assert.equal(parts[0].type, 'image_url');
    assert.equal(parts[0].image_url.url, `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`);
  }
});

test('a picture the model cannot take, or too large for it, goes to the model as JPEG', async () => {
  assert.equal(sniffType(HEIC), 'image/heic');
  const env = images();
  const heic = await attachmentParts(['https://cdn.example.test/IMG_0001'], env, { fetchImpl: served(HEIC, 'application/octet-stream') });
  assert.deepEqual(heic.map((p) => p.image_url.url.slice(0, 23)), ['data:image/jpeg;base64,']);
  assert.equal(env.calls[0].o.format, 'image/jpeg');
  assert.equal(env.calls[0].t.fit, 'scale-down');

  const big = new Uint8Array(MODEL_MAX_BYTES + 10); big.set(PNG);
  const env2 = images();
  const large = await attachmentParts(['https://cdn.example.test/big.png'], env2, { fetchImpl: served(big, 'image/png') });
  assert.equal(large[0].image_url.url.slice(0, 23), 'data:image/jpeg;base64,');
  assert.equal(env2.calls[0].bytes, big.byteLength);

  // without Images a HEIC cannot be read: left out, as before, rather than sent to fail at the model
  assert.deepEqual(await attachmentParts(['https://cdn.example.test/IMG_0002'], {}, { fetchImpl: served(HEIC, 'image/heic') }), []);
});

test('PDFs by their bytes, and what cannot be read is left out', async () => {
  assert.equal(attachmentType('application/octet-stream', 'https://cdn.example.test/f', PDF.buffer), 'application/pdf');
  const pdf = await attachmentParts(['https://cdn.example.test/f'], {}, { fetchImpl: served(PDF, 'application/octet-stream') });
  assert.equal(pdf[0].type, 'file');
  assert.deepEqual(await attachmentParts(['https://cdn.example.test/gone'], {}, { fetchImpl: served(PNG, 'image/png', 404) }), []);
  assert.deepEqual(await attachmentParts(['https://cdn.example.test/t.txt'], {}, { fetchImpl: served(Buffer.from('hello'), 'text/plain') }), []);
  // a channel's own download kept in KV (WeChat), its type from the bytes when the metadata has none
  const RL = { getWithMetadata: async () => ({ value: PNG.buffer.slice(0), metadata: {} }) };
  assert.equal((await attachmentParts(['kv:wx:1'], { RL }))[0].image_url.url.slice(0, 22), 'data:image/png;base64,');
});

test('a picture that could not be read is answered in the conversation language and assumes no people search', () => {
  assert.match(imageUnreadLine(true), /^[^a-zA-Z]+$/);
  assert.match(imageUnreadLine(true), /想问什么/);
  assert.doesNotMatch(imageUnreadLine(true), /找谁/);
  assert.doesNotMatch(imageUnreadLine(false), /looking for/);
});

const langOf = (t) => /[一-鿿]/.test(t) ? 'zh' : /\b(who|what|the|is|are|tell|me)\b/i.test(t) ? 'en' : null;

test('"hi" after 新会话 keeps the language of the conversation, not the model guess', () => {
  // the record is empty after 新会话; their last turn was in Chinese (h:zh true)
  assert.equal(keptTurnLang('hi', [], true, langOf), 'zh');
  assert.equal(keptTurnLang('hi', undefined, false, langOf), 'en');
  // with a record, their last message that shows a language decides, as before
  assert.equal(keptTurnLang('1', [{ from: 'user', text: '有谁在等我' }, { from: 'find', text: 'No one' }], false, langOf), 'zh');
  assert.equal(keptTurnLang('hi', [{ from: 'user', text: 'who is here' }], true, langOf), 'en');
  // a message with its own language, or nothing known about the person: the turn decides as before
  assert.equal(keptTurnLang('who is speaking today', [], true, langOf), null);
  assert.equal(keptTurnLang('hi', [], undefined, langOf), null);
});

test('the greeting in an event without a menu names that event, in the conversation language', () => {
  const zh = welcomeLineInfo('NeurIPS 2026', 'a network', ' When you say who you are, say it as: "I\'m a network".', true);
  assert.match(zh, /this is NeurIPS 2026/);
  assert.match(zh, /"在 NeurIPS 2026"/);
  assert.match(zh, /Write it in Chinese/);
  assert.match(zh, /as a network\. When you say who you are/);
  const en = welcomeLineInfo('NeurIPS 2026', 'a network', '', false);
  assert.match(en, /Write it in English/);
  assert.doesNotMatch(en, /AI Engineer Shanghai/);
});

test('a member bot is told which event the conversation is in, so "this time" is that one', () => {
  const sys = turnSystem('You are Ada.', [], 'chat', { here: nodeConf('neurips-2026').name }, '', '[S1] AI Engineer Shanghai: 这次来想认识做 agent 的人')(true);
  assert.match(sys, /Where this conversation is: NeurIPS 2026\. "This time", "here", "this event" \(这次、这里、这个活动\) mean NeurIPS 2026/);
  assert.match(sys, /never as "this time"/);
  assert.doesNotMatch(turnSystem('You are Ada.', [], 'chat', {}, '', '')(true), /Where this conversation is/);
});
