// neu.rip's live board apart from Livehouse (11-30): rows carry their node, Livehouse reads AIE's (and the rows from
// before the split), the neu.rip board reads its node from the running totals
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pulseAdd, pulseInit, pulseNode, pulseRead, PULSE_AIE } from '../../relink-relay/live/pulse.js';
import { pulseBoard, NEURIP_NODE, NEURIP_LIVE_PAGE } from '../../relink-relay/live/neurip-live.js';

function store() {
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (q, ...a) => { const st = db.prepare(q); const r = /^\s*(SELECT|PRAGMA)/i.test(q) ? st.all(...a) : (st.run(...a), []); return { toArray: () => r.map((x) => ({ ...x })) }; } };
  return { db, sql };
}

test('rows from before the split: named nodes and their people move, the rest stay on Livehouse', () => {
  const { db, sql } = store();
  db.exec('CREATE TABLE pulse (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, ch TEXT, who TEXT, d TEXT)');
  const ins = db.prepare('INSERT INTO pulse (at, kind, ch, who, d) VALUES (?, ?, ?, ?, ?)'), t = Date.now() - 6e5;
  ins.run(t, 'join', 'web', 'web-sa', JSON.stringify({ node: NEURIP_NODE }));
  ins.run(t + 1, 'msg', 'web', 'web-sa', JSON.stringify({ text: '3d graph' }));
  ins.run(t + 2, 'join', 'web', 'web-sb', JSON.stringify({ node: PULSE_AIE }));
  ins.run(t + 3, 'msg', 'web', 'web-sb', JSON.stringify({ text: '谁在做 agent 评测？' }));
  ins.run(t + 4, 'msg', 'web', 'web-sc', JSON.stringify({ text: 'hi' }));
  pulseInit(sql);
  const aie = pulseRead(sql, { node: PULSE_AIE, start: 1 }).rows.map((r) => r.text).filter(Boolean);
  assert.deepEqual(aie.sort(), ['hi', '谁在做 agent 评测？']);
  const nr = pulseRead(sql, { node: NEURIP_NODE, start: 1 }).rows.map((r) => r.text).filter(Boolean);
  assert.deepEqual(nr, ['3d graph']);
  assert.equal(pulseBoard(sql, { node: NEURIP_NODE, from: 1 }).metrics.msgs, 1);
});

test('a web turn names its page, and everything after it lands on that board', () => {
  const { sql } = store();
  pulseNode(sql, 'web-sx', NEURIP_NODE);
  pulseAdd(sql, { kind: 'msg', ch: 'web', who: 'web-sx', text: 'who works on long-context evals', first: true });
  pulseAdd(sql, { kind: 'tool', ch: 'web', who: 'web-sx', tools: ['find_people'], ms: 4000 });
  pulseNode(sql, 'web-sy', 'site:i.and.bot');
  pulseAdd(sql, { kind: 'msg', ch: 'web', who: 'web-sy', text: 'What is Youth Cloud?' });
  pulseAdd(sql, { kind: 'tap', ch: 'web', who: 'web-sz', what: 'Papers', node: NEURIP_NODE });
  const nr = pulseRead(sql, { node: NEURIP_NODE, start: 1 }).rows;
  assert.equal(nr.length, 3);
  assert.equal(pulseRead(sql, { node: PULSE_AIE, start: 1 }).rows.length, 0);
  const b = pulseBoard(sql, { node: NEURIP_NODE, from: 1 });
  assert.equal(b.metrics.people, 2);
  assert.equal(b.metrics.msgs, 1);
  assert.equal(b.metrics.taps, 1);
  assert.equal(b.speed.p50, 4000);
  assert.equal(b.hours.length, 48);
  assert.equal(b.hours.at(-1).msg, 1);
});

test('the board has its own page and token scope', () => {
  assert.match(NEURIP_LIVE_PAGE, /SCOPE='neurips'/);
  assert.match(NEURIP_LIVE_PAGE, /'\/dashboard\/api'/);
  assert.match(NEURIP_LIVE_PAGE, /'\/ops\/api\/neurips'/);
});
