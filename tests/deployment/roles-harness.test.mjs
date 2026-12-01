import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roleFromCode, roleState, roleFind, roleConfirm, roleArea, roleDrop } from '../../relink-relay/live/roles.js';

// the speaker and organizer links in the harness (relink-relay/live/roles.js, 11-04, the user: "把给speaker 和 organizer
// 的专门进入链接链路做好"): a poster's shared link, a personal link, and what each step leaves in their draft
const store = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };
const kv = () => {
  const m = new Map();
  return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); },
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
};
const d = { profile: async () => { throw new Error('no bot'); } };

function room(contact = 'web-x1') {
  const st = store(), env = { RL: kv() }, calls = [];
  env.RL.m.set('prep:junlv', JSON.stringify({ name: '吕峻', name_alt: 'Jun Lv', affiliation: 'Moonshot', focus: '长上下文推理', when: '11/05 10:00 主会场', links: { gh: 'https://github.com/junlv' } }));
  env.RL.m.set('prep:satviksinha', JSON.stringify({ name: 'Satvik Sinha', affiliation: 'Vercel', focus: 'Agents on the edge', links: {} }));
  const o = { env, st, zh: true, net: 'AIE Shanghai', node: 'aie', contact, call: async (path, body) => { calls.push([path, body]); return {}; }, d };
  return { st, env, calls, o };
}

test('the shared speaker link: STATE asks who they are, role_find narrows by name, role_confirm seeds the draft', async () => {
  const r = room();
  await roleFromCode(r.st, { node: 'aie', role: 'speaker', shared: true }, 'AIESPEAK');
  assert.equal((await r.st.get('role')).shared, true);
  const [line] = await roleState(r.env, d, await r.st.get('role'), 'aie', true);
  assert.match(line, /SPEAKER link \(shared by all speakers\)/);
  assert.match(line, /role_find \{name\}/);
  const f = await roleFind(r.env, d, 'aie', '我是吕峻', true);
  assert.match(f.info, /on the programme whose name fits/);
  assert.match(f.info, /"key":"junlv"/);
  assert.doesNotMatch(f.info, /satviksinha/);
  const c = await roleConfirm(r.o, 'junlv');
  assert.match(c.show, /吕峻/);
  assert.match(c.info, /confirmed/);
  assert.deepEqual(r.calls.map((x) => x[0]), ['im/role', 'im/text']);
  assert.equal(r.calls[0][1].role, 'speaker');
  assert.equal(r.calls[1][1].by, 'organizers');
  assert.equal(r.env.RL.m.get('rolepre:junlv'), 'web-x1');
  const after = await r.st.get('role');
  assert.ok(after.done && after.confirmed);
  assert.match((await roleState(r.env, d, after, 'aie', true))[0], /are confirmed as 吕峻/);
});

test('one person per prepared speaker on the shared link', async () => {
  const a = room('web-a1'), b = room('web-b1');
  b.env.RL = a.env.RL;
  for (const r of [a, b]) await roleFromCode(r.st, { node: 'aie', role: 'speaker', shared: true }, 'AIESPEAK');
  await roleConfirm(a.o, 'junlv');
  const again = await roleConfirm({ ...b.o, env: a.env }, 'junlv');
  assert.match(again.info, /someone else already confirmed/);
  assert.ok(!(await b.st.get('role')).done);
});

test('no close name: all prepared speakers go to the model to judge; a wrong key asks for role_find', async () => {
  const r = room();
  await roleFromCode(r.st, { node: 'aie', role: 'speaker', shared: true }, 'AIESPEAK');
  const f = await roleFind(r.env, d, 'aie', 'Zhang Wei', true);
  assert.match(f.info, /No speaker on the programme fits the name closely/);
  assert.match(f.info, /junlv/);
  assert.match(f.info, /satviksinha/);
  assert.match((await roleConfirm(r.o, 'nobody')).info, /role_find with their name first/);
});

test('a personal link: STATE shows who it was prepared for and asks to confirm; no key needed', async () => {
  const r = room();
  await roleFromCode(r.st, { node: 'aie', role: 'speaker', prep: 'satviksinha' }, 'STSVK234');
  const [line] = await roleState(r.env, d, await r.st.get('role'), 'aie', false);
  assert.match(line, /personal SPEAKER link prepared for .*Satvik Sinha/);
  assert.match((await roleConfirm(r.o)).info, /confirmed/);
  assert.equal(r.env.RL.m.get('rolecode:STSVK234'), 'web-x1');
});

test('the shared organizer link: role_area keeps the name and the requests that can come to them', async () => {
  const r = room();
  await roleFromCode(r.st, { node: 'aie', role: 'organizer', shared: true }, 'AIEORG');
  assert.match((await roleState(r.env, d, await r.st.get('role'), 'aie', true))[0], /ORGANIZER link \(shared by all organizers\)/);
  const a = await roleArea(r.o, { name: '王芳', area: '媒体', requests: '采访' });
  assert.match(a.info, /kept/);
  assert.equal(r.calls[0][1].area, '媒体；对接：采访');
  assert.equal(await r.st.get('im:name'), '王芳');
  assert.ok((await r.st.get('role')).done);
});

test('role_drop sets the link aside; the harness reads role.role, has the tools, and the rule', async () => {
  const r = room();
  await roleFromCode(r.st, { node: 'aie', role: 'speaker', shared: true }, 'AIESPEAK');
  await roleDrop(r.o);
  assert.equal(await r.st.get('role'), undefined);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /role\?\.kind/);
  assert.match(src, /if \(role\?\.role\) for \(const l of await roleState\(/);
  assert.match(src, /\|role_find\|role_confirm\|role_check\|role_area\|role_drop\|/);
  assert.match(src, /- role_find \{name\}/);
  assert.match(src, /A speaker or organizer link \(STATE says so\) comes first/);
});

test('a shared link never claims a bot by its name: only a prepared record, and no handle goes to the draft', async () => {
  const r = room();
  const dBot = { profile: async (e, h) => ({ name: 'Yi Peng', affiliation: 'and.bot', links: {} }) };
  await roleFromCode(r.st, { node: 'aie', role: 'speaker', shared: true }, 'AIESPEAK');
  const c = await roleConfirm({ ...r.o, d: dBot }, 'yipeng');
  assert.match(c.info, /role_find with their name first/);
  assert.equal(r.calls.length, 0);
  assert.equal(r.env.RL.m.get('rolepre:yipeng'), undefined);
  await roleConfirm({ ...r.o, d: dBot }, 'junlv');
  assert.equal(r.calls[0][0], 'im/role');
  assert.equal(r.calls[0][1].handle, undefined);
});

test('every programme speaker can be found, not only the prepared ones, and confirmed from the programme', async () => {
  const r = room();
  await roleFromCode(r.st, { node: 'aie', role: 'speaker', shared: true }, 'AIESPEAK');
  const f = await roleFind(r.env, d, 'aie', 'Marco Casalaina', false);
  assert.match(f.info, /"key":"prog-marco-casalaina-0"/);
  assert.match(f.info, /From Models to Working Enterprise Agents/);
  const c = await roleConfirm({ ...r.o, zh: false }, 'prog-marco-casalaina-0');
  assert.match(c.info, /confirmed/);
  assert.match(c.show, /Marco Casalaina/);
  assert.equal(r.env.RL.m.get('rolepre:prog-marco-casalaina-0'), 'web-x1');
  assert.equal(r.calls[0][1].handle, undefined);
  assert.match(r.calls[1][1].text, /From Models to Working Enterprise Agents/);
  assert.equal(r.calls[1][1].by, 'organizers');
  // the whole programme goes to the model when no name fits
  const all = await roleFind(r.env, d, 'aie', 'Zhang Wei', false);
  assert.ok((all.info.match(/"key":/g) || []).length > 50);
});
