import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaAsk, agendaView, agendaDingtalk, agendaFeishu, agendaText } from '../../relink-relay/live/instant/agenda-view.js';

const welcomeQuestions = ['现在在讲什么、下一场在哪？', "What's on now and what's next?"];
const ask = text => agendaAsk(text, welcomeQuestions);

const slot = (code, start, end, room, title, kind = 'talk', who = 'A Person') => ({ id: `x-${code}`, code, kind, start: `2026-11-05T${start}:00+08:00`, end: `2026-11-05T${end}:00+08:00`,
  room: room === 'main' ? '主会场' : 'AI应用分会场', room_id: room, title, title_en: `${title} (en)`, status: 'confirmed', speakers: kind === 'break' ? [] : [{ name: { cn: who, en: who }, company: { cn: '公司', en: 'Co' }, role: 'speaker' }] });
const talks = [
  slot('', '09:30', '09:35', 'main', '开场', 'welcome'),
  slot('t01', '09:35', '10:00', 'main', '上午第一场'),
  slot('t02', '10:00', '10:30', 'main', '上午第二场'),
  slot('', '10:30', '10:45', 'main', '茶歇', 'break'),
  slot('t03', '13:30', '14:00', 'main', '下午主会场一'),
  slot('t04', '14:00', '14:30', 'main', '下午主会场二'),
  slot('t05', '13:30', '14:00', 'applications', '下午分会场一'),
  slot('t06', '14:00', '14:30', 'applications', '下午分会场二')
];
const at = (hm) => Date.parse(`2026-11-05T${hm}:00+08:00`);

test('the programme button, "议程" and "agenda" with a time or room open the view; questions do not', () => {
  assert.deepEqual(ask('现在在讲什么、下一场在哪？'), { arg: '', zh: true });
  assert.deepEqual(ask("What's on now and what's next?"), { arg: '', zh: false });
  assert.deepEqual(ask('议程 11/5 下午 分会场'), { arg: '11/5 下午 分会场', zh: true });
  assert.equal(ask('agenda 11/5 PM').zh, false);
  for (const q of ['议程表在哪', 'Ryo Lu 讲什么', '下午有什么关于 agent 的', '讲讲「上午第一场」这场']) assert.equal(ask(q), null, q);
});

test('before it starts: the first half-day, the next talk flagged, breaks left out', () => {
  const v = agendaView(talks, true, '', at('08:00'));
  assert.equal(v.half, '2026-11-05a');
  assert.deepEqual(v.groups[0].rows.map((r) => [r.title, r.flag]), [['上午第一场', '下一场'], ['上午第二场', '']]);
  assert.match(v.status, /大会 11\/5 开始/);
  assert.deepEqual(v.nav.map(([, c]) => c), ['议程 11/5 下午']);
});

test('two rooms at once: each under its name, now and next per room, and a tap for each room', () => {
  const v = agendaView(talks, true, '11/5 下午', at('13:40'));
  assert.deepEqual(v.groups.map((g) => g.name), ['主会场', 'AI应用分会场']);
  assert.deepEqual(v.groups.map((g) => g.rows.map((r) => r.flag)), [['进行中', '下一场'], ['进行中', '下一场']]);
  assert.deepEqual(v.nav.map(([, c]) => c), ['议程 11/5 下午 主会场', '议程 11/5 下午 分会场', '议程 11/5 上午']);
  const one = agendaView(talks, true, '11/5 下午 分会场', at('13:40'));
  assert.deepEqual(one.groups.map((g) => g.name), ['AI应用分会场']);
  assert.equal(one.nav[0][1], '议程 11/5 下午');
});

test('each app gets its own parts: DingTalk links that ask, buttons that page; Feishu buttons; text says what to send', () => {
  const v = agendaView(talks, true, '11/5 下午', at('13:40'));
  const d = agendaDingtalk(v);
  assert.ok(d.btns.length >= 2 && d.btns.length <= 5);
  assert.match(decodeURIComponent(d.text), /讲讲「下午主会场一」这场/);
  assert.equal(d.btns.at(-1).actionURL, 'https://ai.engineer/shanghai/2026/program?day=2026-11-05');
  const f = agendaFeishu(v);
  assert.ok(f.elements.some((e) => e.extra?.value?.a === '讲讲「下午分会场二」这场'));
  assert.ok(f.elements.some((e) => e.tag === 'action' && e.actions.some((b) => b.value?.a === '议程 11/5 上午')));
  const t = agendaText(v, false);
  assert.match(t, /发「议程 11\/5 下午 主会场」/);
  assert.match(t, /14:00  下午主会场二（下一场）/);
});
