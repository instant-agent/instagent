import test from 'node:test';
import assert from 'node:assert/strict';
import { sayAims, aboutUs, line, reviewPrefs } from '../aims.js';

// what a person says in the chat becomes their goals and interests (aims.js); the model is faked with the ops it returns
const env = (ops, seen = []) => ({ BIO_LLM: { chat: async (b) => { seen.push(b.messages[0].content); return { ok: true, text: JSON.stringify({ ops }) }; } } });
const next = ((n) => () => 'a' + (++n))(0);

test('questions about the service are not goals, and never reach the model (30-user test, 11-02)', async () => {
  for (const q of ['what can this do for me?', "What's this for?", 'how does it work', '这个能帮我做什么？', '这是干嘛的', '对我有什么用', '建好了吗']) {
    assert.equal(aboutUs(q), true, q);
    const seen = [];
    const r = await sayAims(env([{ op: 'add', k: 'intent', t: 'x', q }], seen), [], q, { next });
    assert.deepEqual(r.changed, [], q); assert.equal(seen.length, 0, q);
  }
  // asking for people is a goal
  for (const q of ['有人能帮我做客服 agent 上线前的评测吗', 'who here works on barge-in?']) assert.equal(aboutUs(q), false, q);
});

test('settings said in the chat come back as settings, not goals', async () => {
  const text = '联系我只用邮箱，有人找我的话茶歇的时候汇总给我';
  const r = await sayAims(env([{ op: 'set', contact: 'email', when: ['breaks'], q: text }]), [], text, { next });
  assert.deepEqual(r.aims, []);
  assert.deepEqual(r.settings, { contact: 'email', when: ['breaks'], notify: 'digest' });
});

test('one stretch of their words gives one item, not a goal and an interest quoting the same sentence', async () => {
  const text = '我们做中文口语陪练，用的 whisper 改的流式';
  const r = await sayAims(env([
    { op: 'add', k: 'interest', t: '中文语音流式转写', q: text },
    { op: 'add', k: 'intent', t: '用 Whisper 改造的流式陪练', q: text },
  ]), [], text, { next });
  assert.equal(r.aims.length, 1);
});

test('who they are goes to the model, so an investor saying what they look at is read as what they invest in', async () => {
  const seen = [];
  await sayAims(env([], seen), [], '主要看 agent 基础设施', { next, who: { name: '沈知秋', role: 'participant' } });
  assert.match(seen[0], /TA 是谁：沈知秋/);
  assert.match(seen[0], /投资人说“看 X”/);
});

// round 6, the real end-to-end test (reports/sim30/round6-e2e.md, 11-03)
test('a long goal line is cut where a clause ends, never mid-sentence; its own words stay whole', async () => {
  const q = '我在做 and.bot：给技术会议搭一个 agent 网络，每个参会者有自己的 agent，替他先去认识人。';
  const t = '做 and.bot：给技术会议搭 agent 网络，每人有自己的 agent 替他先去认识人';
  const r = await sayAims(env([{ op: 'add', k: 'intent', t, q }]), [], q, { next });
  assert.equal(r.aims[0].t, '做 and.bot：给技术会议搭 agent 网络');
  assert.equal(r.aims[0].q, q);
  // English: at a clause, else at the last space, never inside a word
  assert.equal(line('I run the attendee network at AIE Shanghai and want to meet people building eval tools for agents, plus anyone who ran matchmaking'), 'I run the attendee network at AIE Shanghai and want to meet people building eval tools for agents');
  assert.equal(line('Looking for enterprise customers who deploy retrieval augmented generation pipelines in regulated industries like banking'), 'Looking for enterprise customers who deploy retrieval augmented generation pipelines in regulated');
  // no clause end in reach: kept whole up to twice the length, not cut at 40
  const long = '想认识在大厂做多模态大模型推理加速和显存优化方向的工程师以及做端侧部署和量化工具链的人还有做编译器的人';
  assert.equal(line(long), long);
  // short lines are as they were
  assert.equal(line('找天使投资'), '找天使投资');
});

// 11-05, the user: "默认本来就应该是主动呀": active for everyone until they choose quiet
test('the review page opens "Reaching out" active for everyone; their own choice stays', () => {
  const intent = [{ id: 'a1', k: 'intent', t: '认识做 agent 记忆的工程师', q: '想认识做 agent 记忆的工程师' }];
  assert.equal(reviewPrefs(null, intent).reach, 'active');
  assert.equal(reviewPrefs(null, [{ id: 'a1', k: 'interest', t: '长上下文', q: '长上下文' }]).reach, 'active');
  assert.equal(reviewPrefs(null, []).reach, 'active');
  // a notify said in the chat before the review page: reach still follows what they want
  assert.deepEqual(reviewPrefs({ notify: 'now' }, intent), { notify: 'now', when: ['count', 'breaks'], mode: null, reach: 'active' });
  // chosen on the page or said in the chat: kept
  assert.equal(reviewPrefs({ reach: 'quiet', notify: 'digest' }, intent).reach, 'quiet');
  assert.equal(reviewPrefs({ reach: 'active' }, []).reach, 'active');
});
