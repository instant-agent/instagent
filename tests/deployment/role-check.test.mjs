import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roleCheck, roleConfirm } from '../../relink-relay/live/roles.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const roles = readFileSync(new URL('../../relink-relay/live/roles.js', import.meta.url), 'utf8');

// 11-05, the user: the shared speaker code and the personal link are one path; "问两个从他资料里来的问题，如果回答靠谱就是他；
// 如果不靠谱，还可以继续问"
function kv(o = {}) {
  const m = new Map(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { m, get: async (k, t) => m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null, put: async (k, v) => { m.set(k, v); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
}
function store(o = {}) { const m = new Map(Object.entries(o)); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k) }; }
function setup(verdicts) {
  const RL = kv({ 'prep:robert': { name: 'Robert Pei', focus: 'Agents', about: 'x' }, 'wanted:AB12CD34': { name: 'Robert Pei' }, 'code:AB12CD34': { node: 'n', role: 'speaker', handle: 'robertpei' } });
  const st = store({ role: { role: 'speaker', shared: true, code: 'AIESPEAKER', at: 1 } });
  const asked = [], claimed = [], flags = [];
  const d = {
    sources: async () => [{ label: 'LinkedIn', text: 'Worked at Acme on Foo.' }],
    profile: async () => null,
    json: async (env, msgs, o) => {
      if (o.tag === 'role_check_qs') return { statements: [{ s: 'Q1', true: true }, { s: 'Q2', true: false }, { s: 'Q3', true: true }, { s: 'Q4', true: false }, { s: 'Q5', true: true }] };
      // each verdict becomes what they said about that line: right is what it really is
      asked.push(msgs[1].content); const v = verdicts.shift(), t = /Statement: Q(\d)/.exec(msgs[1].content)[1] % 2 === 1;
      return { said: v === 'unsure' ? 'unsure' : String(v === 'right' ? t : !t) };
    }
  };
  const o = { env: { RL }, st, zh: true, net: 'AIE', node: 'n', contact: 'wxkf:u1', call: async () => ({}), d, claim: async (c) => (claimed.push(c), { line: 'HELLO' }), flag: async (t) => flags.push(t) };
  return { o, RL, st, claimed, flags, asked };
}

test('a shared speaker link with a prepared bot asks from the material before it is theirs', async () => {
  const { o, st, claimed } = setup([]);
  const r = await roleConfirm(o, 'robert');
  assert.match(r.show, /「Q1」/);
  assert.match(r.show, /回「对」或「不对」/);
  assert.equal(st.m.get('role').check.handle, 'robertpei');
  assert.equal(st.m.get('role').check.code, 'AB12CD34');
  assert.deepEqual(claimed, []);
  assert.match(r.info, /role_check \{answer\}/);
  assert.doesNotMatch(r.show, /true/);
});

test('two right answers: the prepared bot is theirs as from their own link', async () => {
  const { o, st, RL, claimed } = setup(['right', 'wrong', 'right']);
  await roleConfirm(o, 'robert');
  let r = await roleCheck(o, 'a1');
  assert.match(r.show, /好。下一句：\n\n「Q2」/);
  r = await roleCheck(o, 'no');
  assert.match(r.show, /好像没对上/);
  r = await roleCheck(o, 'a3');
  assert.equal(r.show, 'HELLO');
  assert.deepEqual(claimed, ['AB12CD34']);
  const role = st.m.get('role');
  assert.equal(role.handle, 'robertpei'); assert.equal(role.wanted, 'AB12CD34'); assert.ok(role.done); assert.equal(role.check, null);
  assert.equal(RL.m.get('rolepre:robert'), 'wxkf:u1');
});

test('not right enough: the prepared bot stays, the team is told, they set up their own', async () => {
  const { o, st, claimed, flags } = setup(['wrong', 'unsure', 'wrong', 'wrong']);
  await roleConfirm(o, 'robert');
  let r;
  for (const x of ['a', 'b', 'c', 'd']) r = await roleCheck(o, x);
  assert.match(r.show, /先不把准备好的 bot 交给你/);
  assert.deepEqual(claimed, []);
  assert.equal(st.m.get('role').checked, 'failed');
  assert.equal(flags.length, 1);
});

test('someone else already holds the prepared bot: the shared link does not ask', async () => {
  const { o, RL } = setup([]);
  RL.m.set('ownerc:robertpei', 'imessage:+1');
  const r = await roleConfirm(o, 'robert');
  assert.match(r.info, /someone else already has the bot/);
});

test('the harness has role_check and claims as the personal link does', () => {
  assert.match(src, /\|role_confirm\|role_check\|role_area\|/);
  assert.match(src, /- role_check \{answer\}/);
  assert.match(src, /if \(tool === "role_check"\) return roleCheck\(o, a\.answer\);/);
  assert.match(src, /const claim = async \(code\) => \{ const r = await this\.wantedClaim\(C\.contact, code\);/);
  assert.match(src, /json: \(env, msgs, o\) => llmJSON\(env, msgs, o\)/);
  assert.match(roles, /if \(role\.check\) return \[`They came in through the event's SPEAKER link and said they are/);
});
