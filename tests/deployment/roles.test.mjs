import test from 'node:test';
import assert from 'node:assert/strict';
import { roleFromCode, roleOnboard, roleGuide, prepRoutes } from '../../relink-relay/live/roles.js';

// speakers and organizers through their own links (relink-relay/live/roles.js): the first steps before the usual setup
const store = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };
const kv = () => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); } }; };
const PROFILE = { name: 'Abdel Mahmoud', affiliation: 'Anterior (Founder & CEO)', links: { site: 'https://www.anterior.com', x: 'https://x.com/abdel' } };

function session(contact = 'web-x1', opts = {}) {
  const st = store(), env = { RL: kv() }, calls = [], said = [];
  env.RL.m.set('node:aie:layers', JSON.stringify({ abdel: { focus: 'talk: t07 The Last Mile', presence: '11/05 10:00-10:30 主会场' } }));
  let ob = { at: 0 };
  const turn = (t, extra = {}) => roleOnboard({
    env, st, t, zh: true, net: 'AIE Shanghai', node: 'aie', contact, ob,
    save: async (o = {}) => { ob = { ...ob, ...o }; },
    reply: async (msg, layer) => { said.push([layer, msg]); return { layer }; },
    call: async (path, body) => { calls.push([path, body]); return {}; },
    ...opts.ask ? { ask: opts.ask } : {},
    d: opts.d || { profile: async (e, h) => { if (h !== 'abdel') throw new Error('agent not ingested'); return PROFILE; } },
    ...extra,
  }).then((r) => { r && (r.ob = ob); return r; });
  return { st, env, calls, said, turn, get ob() { return ob; }, set ob(v) { ob = v; } };
}

test('a guest code or no code leaves the usual setup alone', async () => {
  const s = session();
  assert.equal(await roleFromCode(s.st, { node: 'aie', role: 'attendee' }, 'AIESH26'), null);
  assert.equal(await s.turn('hi'), null);
});

test('a speaker: the prepared name to confirm, then what was prepared and a question from the talk; the draft is marked and seeded', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SABCDEFG');
  assert.equal((await s.turn('hi')).layer, 'role-hello');
  // the hello follows the prepared name's language; a reply in Chinese turns the rest to Chinese
  assert.match(s.said.at(-1)[1], /are you Abdel Mahmoud \(Anterior\)\?/);
  assert.equal((await s.turn('嗯？')).layer, 'role-shown');
  assert.equal((await s.turn('是')).layer, 'role-speaker');
  const msg = s.said.at(-1)[1];
  assert.match(msg, /The Last Mile/); assert.match(msg, /11\/05 10:00/); assert.match(msg, /anterior\.com/);
  assert.match(msg, /确认页上，这些都可以删减和调整/);
  assert.match(msg, /最希望吸引哪些人/);
  assert.deepEqual(s.calls[0], ['im/role', { role: 'speaker', handle: 'abdel', name: 'Abdel Mahmoud' }]);
  assert.equal(s.calls[1][0], 'im/text'); assert.deepEqual(s.calls[1][1].links, ['https://www.anterior.com', 'https://x.com/abdel']);
  assert.equal(s.env.RL.m.get('rolecode:SABCDEFG'), 'web-x1');
  assert.ok(s.ob.started);
  // after that, the usual setup carries on, with the role (and the talk) in the guide's prompt
  assert.equal(await s.turn('想认识做医疗 AI 落地的团队'), null);
  const g = roleGuide(await s.st.get('role'));
  assert.match(g, /SPEAKER/); assert.match(g, /The Last Mile/); assert.match(g, /hope the talk draws/);
});

test('the organisation after the name comes from the agenda, never the job title', async () => {
  const s = session('web-org');
  s.env.RL.m.set('talks:aie', JSON.stringify([{ id: 't07', speakers: [{ handle: 'abdel', name: { en: 'Abdel Mahmoud' }, company: { en: 'Anterior Health', cn: 'Anterior 医疗' }, role: 'Founder & CEO' }] }]));
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SORG');
  await s.turn('hi');
  assert.match(s.said.at(-1)[1], /are you Abdel Mahmoud \(Anterior Health\)\?/);
  assert.doesNotMatch(s.said.at(-1)[1], /CEO/);
  const t = session('web-org2');
  t.env.RL.m.set('prep:leonie', JSON.stringify({ name: 'Leonie Monigatti', title: 'Developer Advocate, Elastic', links: {} }));
  await roleFromCode(t.st, { node: 'aie', role: 'speaker', prep: 'leonie' }, 'SORG2');
  await t.turn('hi');
  assert.match(t.said.at(-1)[1], /are you Leonie Monigatti \(Elastic\)\?/);
  assert.match(t.said.at(-1)[1], /comes with their own context/);
});

test('the question after the list is written from the talk when the model gives one, else the plain line', async () => {
  const s = session('web-q1', { ask: async (m) => { assert.match(m[1].content, /The Last Mile/); return '「你这次讲最后一公里，最想吸引做医院 IT 的人，还是做临床 AI 产品的团队？」'; } });
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SQ1');
  await s.turn('hi'); await s.turn('是的');
  assert.match(s.said.at(-1)[1], /\n\n你这次讲最后一公里，最想吸引做医院 IT 的人，还是做临床 AI 产品的团队？$/);
  const t = session('web-q2', { ask: async () => { throw new Error('down'); } });
  await roleFromCode(t.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SQ2');
  await t.turn('hi'); await t.turn('是');
  assert.match(t.said.at(-1)[1], /你这次讲「The Last Mile」，最希望吸引哪些人/);
});

test('their own name typed back is a yes', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SNAME');
  await s.turn('hi');
  assert.equal((await s.turn('I am Abdel Mahmoud')).layer, 'role-speaker');
});

test('a speaker link someone else confirmed first is not theirs', async () => {
  const s = session('web-x2');
  s.env.RL.m.set('rolecode:SABCDEFG', 'web-x1');
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SABCDEFG');
  await s.turn('hi');
  assert.equal((await s.turn('yes')).layer, 'role-used');
  assert.equal(s.calls.length, 0);
  assert.equal(await s.st.get('role'), undefined);
});

test('"not me", another name, or three turns without a yes, and they go on as a guest', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SABCDEFG');
  await s.turn('hi');
  await s.turn('a'); await s.turn('b');
  assert.equal((await s.turn('c')).layer, 'role-off');
  assert.equal(await s.turn('anything'), null);
  const t = session();
  await roleFromCode(t.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SABCDEFG');
  await t.turn('hi');
  assert.equal((await t.turn('不是')).layer, 'role-off');
  const u = session();
  await roleFromCode(u.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SABCDEFG');
  await u.turn('hi');
  assert.equal((await u.turn('我是王小明')).layer, 'role-off');
});

test('a confirmation said any way is read by the model; no set word is asked for', async () => {
  const judge = { '嗯对，是我本人': 'yes', '我是他的助理，帮他看一下': 'no', '这是什么链接？': 'unclear' };
  for (const [said, want] of Object.entries(judge)) {
    const s = session('web-j', { ask: async (m) => m[0].content.includes('Output only one word') ? judge[m[1].content] : '' });
    await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SJ' + want);
    await s.turn('hi');
    assert.doesNotMatch(s.said.at(-1)[1], /Reply|回「/);
    const r = await s.turn(said);
    assert.equal(r.layer, want === 'yes' ? 'role-speaker' : want === 'no' ? 'role-off' : 'role-shown', said);
    if (want === 'unclear') assert.doesNotMatch(s.said.at(-1)[1], /回「|Reply/);
  }
});

test('a hedged no is a no, and a yes word with a no after it is left to the model', async () => {
  for (const said of ['好像不是我', '对不起，不是我', 'sorry, not me', '嗯…不是']) {
    const s = session();
    await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SHEDGE01');
    await s.turn('hi');
    assert.equal((await s.turn(said)).layer, 'role-off', said);
  }
  let asked = 0;
  const s = session('web-h', { ask: async (m) => m[0].content.includes('Output only one word') ? (asked++, 'unclear') : '' });
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SHEDGE02');
  await s.turn('hi');
  assert.equal((await s.turn('对，但不是这个题目')).layer, 'role-shown');
  assert.equal(asked, 1);
});

test('a thread that stopped at the old name step is asked to confirm the shown name', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'abdel' }, 'SOLD');
  s.ob = { at: 0, rstep: 'name', helloed: true };
  assert.equal((await s.turn('hello?')).layer, 'role-shown');
  assert.match(s.said.at(-1)[1], /Abdel Mahmoud/);
  assert.equal((await s.turn('是')).layer, 'role-speaker');
});

test('a speaker code for a bot that does not exist falls back to the usual setup', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'nobody' }, 'SXXXXXXX');
  assert.equal(await s.turn('hi'), null);
});

test('an organizer: their name, what they look after, then the requests they take on', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'organizer' }, 'OABCDEFG');
  assert.equal((await s.turn('hi')).layer, 'role-hello');
  assert.equal((await s.turn('李梦莹')).layer, 'role-name');
  assert.equal((await s.turn('场地和志愿者')).layer, 'role-area');
  assert.match(s.said.at(-1)[1], /专门对接的需求/);
  assert.equal((await s.turn('赞助商和媒体的对接都找我')).layer, 'role-organizer');
  assert.match(s.said.at(-1)[1], /直接转给你/); assert.match(s.said.at(-1)[1], /想认识谁/);
  assert.deepEqual(s.calls.map(([p]) => p), ['im/role', 'im/role', 'im/say', 'im/role', 'im/say']);
  assert.equal(s.calls[1][1].area, '场地和志愿者');
  assert.equal(s.calls[3][1].area, '场地和志愿者；对接：赞助商和媒体的对接都找我');
  const g = roleGuide(await s.st.get('role'));
  assert.match(g, /ORGANIZER/); assert.match(g, /赞助商和媒体/);
});

test('an organizer with no particular requests goes on to the usual setup', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'organizer' }, 'ONONE');
  await s.turn('hi'); await s.turn('李梦莹'); await s.turn('场地');
  const n = s.calls.length;
  assert.equal((await s.turn('没有')).layer, 'role-organizer');
  assert.equal(s.calls.length, n);
  assert.doesNotMatch(s.said.at(-1)[1], /直接转给你/);
  assert.ok((await s.st.get('role')).done);
});

test('after an organizer\'s first steps: FAQ goes to their agent, their context and goals go on as usual', async () => {
  const s = session();
  await roleFromCode(s.st, { node: 'aie', role: 'organizer' }, 'OFAQ');
  await s.turn('hi'); await s.turn('李梦莹'); await s.turn('场地'); await s.turn('没有');
  assert.equal(await s.turn('这次想多认识做 agent 基础设施的创业者，平时喜欢爬山'), null);
  assert.equal((await s.turn('FAQ：会场在哪？世博中心 3 楼。有录播吗？会后一周发。')).layer, 'role-faq');
  assert.equal(s.calls.at(-1)[1].label, '组织者给的 FAQ');
  assert.equal((await s.turn('有午饭吗？\n有，12 点在 B 厅。\nWi-Fi 密码是多少？\n现场公布，签到台也有。')).layer, 'role-faq');
});

test('a name with an alias in brackets confirms on either part', async () => {
  for (const said of ['杨滢', '屠龙的胭脂井', '杨滢（屠龙的胭脂井）']) {
    const s = session('web-y', { d: { profile: async () => ({ name: '杨滢（屠龙的胭脂井）', links: {} }) } });
    s.env.RL.m.set('node:aie:layers', JSON.stringify({ yy: { focus: 'talk: t09', presence: '' } }));
    await roleFromCode(s.st, { node: 'aie', role: 'speaker', handle: 'yy' }, 'SYY');
    await s.turn('hi');
    assert.equal((await s.turn(said)).layer, 'role-speaker', said);
  }
});

test('an organizer whose link names a bot: the name, yes, what is there and what they look after; the bot is claimed', async () => {
  const s = session('web-o1');
  await roleFromCode(s.st, { node: 'aie', role: 'organizer', handle: 'abdel' }, 'OABDEL01');
  assert.equal((await s.turn('hi')).layer, 'role-hello');
  assert.match(s.said.at(-1)[1], /Abdel Mahmoud/);
  assert.equal((await s.turn('yes')).layer, 'role-shown-ok');
  assert.match(s.said.at(-1)[1], /anterior\.com/); assert.match(s.said.at(-1)[1], /Which part of the event do you look after/);
  assert.deepEqual(s.calls[0], ['im/role', { role: 'organizer', handle: 'abdel', name: 'Abdel Mahmoud' }]);
  assert.equal(s.env.RL.m.get('rolecode:OABDEL01'), 'web-o1');
  assert.equal((await s.turn('嘉宾接待')).layer, 'role-area');
  assert.deepEqual(s.calls.at(-2), ['im/role', { role: 'organizer', handle: 'abdel', area: '嘉宾接待' }]);
  assert.equal((await s.turn('嘉宾的行程问题')).layer, 'role-organizer');
  assert.deepEqual(s.calls.at(-2), ['im/role', { role: 'organizer', handle: 'abdel', area: '嘉宾接待；对接：嘉宾的行程问题' }]);
  assert.ok(s.ob.started);
  const g = roleGuide(await s.st.get('role'));
  assert.match(g, /ORGANIZER/); assert.match(g, /嘉宾接待/); assert.match(g, /tastes outside work/);
});

test('prepared context alone is not a bot: the speaker confirms it, nothing is claimed, the draft is seeded', async () => {
  const s = session('web-p1');
  s.env.RL.m.set('prep:leonie', JSON.stringify({ name: 'Leonie Monigatti', name_alt: '', title: 'Developer Advocate, Elastic', focus: 'Agent memory', when: '11/06 14:00 主会场', about: 'Writes about retrieval and agent memory.', links: { x: 'https://x.com/helloiamleonie', site: 'https://www.leoniemonigatti.com' } }));
  await roleFromCode(s.st, { node: 'aie', role: 'speaker', prep: 'leonie' }, 'SLEONIE1');
  await s.turn('hi');
  assert.match(s.said.at(-1)[1], /Leonie Monigatti/); assert.match(s.said.at(-1)[1], /Elastic/);
  assert.equal((await s.turn('yes')).layer, 'role-speaker');
  assert.match(s.said.at(-1)[1], /Agent memory/);
  assert.deepEqual(s.calls[0], ['im/role', { role: 'speaker', name: 'Leonie Monigatti' }]);
  assert.match(s.calls[1][1].text, /retrieval and agent memory/);
  assert.deepEqual(s.calls[1][1].links, ['https://x.com/helloiamleonie', 'https://www.leoniemonigatti.com']);
});

test('the other-script name confirms too, and an organizer with prepared context goes on to what they look after', async () => {
  const s = session('web-p2');
  s.env.RL.m.set('prep:sophia', JSON.stringify({ name: 'Sophia X Hu', name_alt: '胡晓', links: {} }));
  await roleFromCode(s.st, { node: 'aie', role: 'organizer', prep: 'sophia' }, 'OSOPHIA1');
  assert.equal((await s.turn('hi')).layer, 'role-hello');
  assert.equal((await s.turn('胡晓')).layer, 'role-shown-ok');
  assert.deepEqual(s.calls[0], ['im/role', { role: 'organizer', name: 'Sophia X Hu' }]);
  assert.equal((await s.turn('志愿者')).layer, 'role-area');
  assert.deepEqual(s.calls.at(-2), ['im/role', { role: 'organizer', area: '志愿者' }]);
});

test('standby records: operator only; copied from a bot before it goes', async () => {
  const env = { RL: (() => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; })() };
  const d = { authed: (r) => r.headers.get('x-relay-key') === 'ops', profile: async (e, h) => h === 'yee' ? { name: 'Yee', affiliation: 'and.bot', links: { x: 'https://x.com/yee' }, sourceIndex: [{ label: 'site', url: 'https://yee.example' }] } : Promise.reject(new Error('agent not ingested')) };
  const go = (method, path, body, ops = true) => prepRoutes(new Request('https://r' + path, { method, headers: ops ? { 'x-relay-key': 'ops' } : {}, body: body ? JSON.stringify(body) : undefined }), env, new URL('https://r' + path), d).then((r) => r.json().then((j) => [r.status, j]));
  assert.equal((await go('GET', '/admin/prep/yee', null, false))[0], 401);
  const [, made] = await go('POST', '/admin/prep/yee/from-bot');
  assert.equal(made.prep.name, 'Yee'); assert.deepEqual(made.prep.sources, [{ label: 'site', url: 'https://yee.example' }]);
  assert.equal((await go('POST', '/admin/prep/nobody/from-bot'))[1].error, 'no_bot');
  assert.equal((await go('PUT', '/admin/prep/x1', { name: 'X One' }))[1].ok, true);
  assert.equal((await go('GET', '/admin/prep/x1'))[1].name, 'X One');
});

test('a shared talk: either speaker\'s name confirms', async () => {
  for (const said of ['David Li', 'alex triplett', '李正楠']) {
    const s = session('web-p3');
    s.env.RL.m.set('prep:pair', JSON.stringify({ name: 'David Li & Alex Triplett', name_alt: '李正楠、Alex Triplett', links: {} }));
    await roleFromCode(s.st, { node: 'aie', role: 'speaker', prep: 'pair' }, 'SPAIR001');
    await s.turn('hi');
    assert.equal((await s.turn(said)).layer, 'role-speaker', said);
  }
});
