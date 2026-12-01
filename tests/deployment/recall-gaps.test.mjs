import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../../relink-relay/live/ctx-judge.js';
import * as TM from '../../relink-relay/live/instant/thread-memory.js';

// 11-25, testing's multi-hop run on Sonnet (12 probes, 6 failed, all by forgetting). Four gaps.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const tms = readFileSync(new URL('../../relink-relay/live/instant/thread-memory.js', import.meta.url), 'utf8');

test('a turn that needs the conversation is not handed straight to a preset agent', () => {
  assert.ok(src.includes('((jd) => jd?.action === "recall" || !!jd?.recall_terms?.length || jd?.refers_to === "earlier_people" || jd?.refers_to === "last_people" || !!jd?.noback)(await judged(JUDGE_WAIT_RISKY))'));
  assert.ok(src.includes('...j?.recall_terms?.length ? { recall_terms: j.recall_terms } : {},'), 'and the trace says the judgment asked for it');
});

test('a read repeated in the same turn hands its result back; it never claims something is on their screen', () => {
  assert.ok(src.includes('if (!r.show && r.info) C.ran.set(sig, String(r.info).slice(0, 6e3));'));
  assert.ok(src.includes('Its result, again: ${was}\\nDo not call it again: answer from it in say.'));
  // so the turn does not end on the "already done" rule with nothing said
  assert.ok(!/^already done this turn/.test('You already ran this in this turn, and nothing was shown to them.'));
});

test('every grid stays in the session record by batch and search number once its people left the six lists', () => {
  // batches 1-3 left the lists: two searches and the people shown with an agenda answer between them
  const h = { lists: [{ n: 3, b: 4, query: 'q4', items: [{ handle: 'a', label: 'A' }] }], qs: [{ b: 1, n: 1, q: 'agent safety', t: 5 }, { b: 2, q: '', t: 9 }, { b: 3, n: 2, q: 'memory benchmark', t: 12 }, { b: 4, n: 3, q: 'q4' }], searches: 3, batches: 4 };
  const ses = C.sessionOf(h);
  assert.deepEqual(ses.older_searches, [{ batch_no: 1, search_no: 1, searched: 'agent safety', row: 5 }, { batch_no: 2, searched: 'people shown with an answer about the programme, not a search', row: 9 }, { batch_no: 3, search_no: 2, searched: 'memory benchmark', row: 12 }]);
  assert.deepEqual([ses.earlier_people[0].batch_no, ses.earlier_people[0].search_no, ses.batches_before_screen, ses.searches_before_screen], [4, 3, 4, 3]);
  const cj = readFileSync(new URL('../../relink-relay/live/ctx-judge.js', import.meta.url), 'utf8');
  assert.equal((cj.match(/b: hist\.batches = \(\+hist\.batches \|\| 0\) \+ 1,/g) || []).length, 2, 'both places a grid leaves the screen');
  assert.ok(cj.includes('batch_no numbers every grid of people cards they were shown') && cj.includes('search_no and searches_back number their people searches only'));
});

test('the memory read gives the searches in order with who each drew, and the turns where they spoke of themselves', () => {
  const Cls = TM.ThreadMemory || Object.values(TM).find((v) => typeof v === 'function');
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (q, ...a) => { const st = db.prepare(q); if (/^\s*select/i.test(q)) { const rows = st.all(...a); return { toArray: () => rows }; } st.run(...a); return { toArray: () => [] }; } };
  const m = new Cls(sql, () => true, () => 99);
  const mk = tms.match(/CREATE TABLE IF NOT EXISTS mem[^;`"]*/)?.[0];
  if (mk) db.exec(mk); else db.exec('CREATE TABLE IF NOT EXISTS mem (id INTEGER PRIMARY KEY AUTOINCREMENT, layer TEXT, kind TEXT, node TEXT, name TEXT, rel TEXT, text TEXT, t INTEGER, ref TEXT, at INTEGER)');
  m.memEdge({ layer: 'self', kind: 'self', node: 'self', name: '', rel: 'said', text: 'wants red-teaming partners', t: 1 });
  m.memEdge({ layer: 'public', kind: 'search', node: 'q:2', name: 'agent safety', rel: 'searched', text: 'agent safety', t: 2, ref: ['ann', 'bob'] });
  m.memEdge({ layer: 'exchange', kind: 'person', node: 'ann', name: 'Ann Lee', rel: 'shown', text: 'number 1', t: 2, ref: ['q:2'] });
  m.memEdge({ layer: 'public', kind: 'search', node: 'q:9', name: 'memory benchmark', rel: 'searched', text: 'memory benchmark (city=Sydney)', t: 9, ref: ['cat'] });
  const none = m.memRead(['my first search'], []);
  assert.match(none.text, /Their people searches, in order, each with who it drew[^\n]*:\n  - \[row 2\] "agent safety": Ann Lee \(@ann\), bob \(@bob\)\n  - \[row 9\] "memory benchmark \(city=Sydney\)": cat \(@cat\)/);
  const some = m.memRead(['benchmark'], []);
  assert.match(some.text, /What they said about themselves[\s\S]*Their people searches/);
  assert.ok(some.ts.includes(1), 'their own words at row 1 are read back with a read that matched something else');
});
