import './log-test-context.mjs';
import { ThreadMemory } from '../../relink-relay/live/instant/thread-memory.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../../relink-relay/live/ctx-judge.js';

// 11-24, the user on long conversations: "一定要完整保存。但也要为每个人记忆抽出关键点。不可能全部塞上下文，但是也不要过早过度压缩或截断。
// 要详细sonnet模型可以做足够处理，只要把一些提示词和工具的不要信息做编译清洗，保持上下文干净但又有工具节点痕迹". And before it:
// "压缩有没有以保留重要行动和网络节点的方式，能够再次连接到完整上下文加强recall的表现". Flag RECORD_FULL (with SESSION_REC).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cutFn = (head) => { const a = src.indexOf(head); assert.ok(a > 0, head); const b = src.indexOf('\n}\n', a); return src.slice(a, b + 2); };

test('the budgets: twice the room, long user messages, older outputs at 800, folding only when it no longer fits', () => {
  const m = src.match(/var HXF = \{ \.\.\.HX, RECENT: (\S+), ITEM: (\S+), OUT_NEW: (\S+), OUT_OLD: (\S+), OUT_KEEP: (\S+), SUM: (\S+), STORE: (\S+) \};/);
  assert.deepEqual(m.slice(1).map((x) => +x.replace(',', '')), [6e4, 12e3, 3e3, 800, 6, 6e3, 19e5]);
  assert.ok(src.includes('if (rows.length < 60 || size < B.RECENT * 0.9) return;'), 'nothing folded while the record fits');
  assert.ok(src.includes('String(text).slice(0, this.env.RECORD_FULL === "on" ? HXF.STORE : 8e3)'), 'stored whole');
  assert.ok(src.includes('PEOPLE: one line per person') && src.includes('as "@handle (Name): …"'), 'folded into key points with handles, not prose');
  assert.ok(/RECORD_FULL = "on"/.test(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8')));
  assert.ok(/^RECORD_FULL = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')));
});

test('a tool keeps a clean trace: the tool, whom or what for, what came of it', () => {
  const toolTrace = new Function(`${cutFn('function toolTrace(tool, args, r) {')}; return toolTrace;`)();
  const t = toolTrace('find_people', { need: 'agent memory', more: false, filters: { topic: 'agent memory', city: 'Sydney', student: 'no', exclude: [], other: [] } }, { handoff: { action: 'find' } });
  assert.equal(t, 'need: agent memory; filters: topic=agent memory, city=Sydney, student=no -> handed over (find)');
  const k = toolTrace('knock', { to: 'ada', note: 'compare notes' }, { info: 'Sent to Ada Lin. [[img:/api/d/x/c0.jpg]] https://x.y/a.jpg  They are told.' });
  assert.equal(k, 'to: ada; note: compare notes -> Sent to Ada Lin. They are told.');
  assert.ok(toolTrace('ask_person', { handle: 'neurips-agenda', question: 'when is it?\n\n[Shown to them before, in this order: …]' }, { handoff: { action: 'agent', handle: 'neurips-agenda' } }).startsWith('handle: neurips-agenda; question: when is it? -> handed over (agent @neurips-agenda)'));
});

test('a long message of theirs is read long, and says how much more the transcript holds', () => {
  const hLine = new Function('HX', 'FINDER', 'hideCodes', `${cutFn('function hLine(r, name, B = HX) {')}; return hLine;`)({ ITEM: 4e3 }, 'find', (t) => String(t || ''));
  const long = 'x'.repeat(15000);
  assert.ok(hLine({ role: 'user', at: Date.now(), text: long }, () => '', { ITEM: 12e3 }).endsWith('[3000 more characters of this message are kept in the transcript]'));
});

test('the record index reads the transcript back: pointers and words, a long paste by the passages around the words', () => {
  const now = 1e12;
  let st = C.ctxAfter(null, { now, turn: 3, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'x', items: [{ id: 's:1', kind: 'workshop', title: 'W one' }, { id: 's:3', kind: 'workshop', title: 'Resource-Aware Agentic AI' }] });
  const pick = C.parseJudge({ refers_to: 'last_agenda', action: 'agenda', pick: [2] }, st);
  st = C.ctxAfter(st, { now, turn: 7, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'ok', judge: pick, said: "I'll go to the second one first" });
  assert.equal(st.hist.chose[0].t, 7, 'the choice points at its turn');
  const cs = C.judgeState(st, { now, session: true });
  const j = C.parseJudge({ refers_to: 'none', action: 'recall', recall_terms: ['workshop', 'go first', 'x'] }, cs);
  assert.deepEqual(j.recall_terms, ['workshop', 'go first']);
  assert.deepEqual(C.recallWant(j, cs), { ids: [7], terms: ['workshop', 'go first'] });
  assert.equal(C.recallWant(C.parseJudge({ refers_to: 'none', action: 'chitchat' }, cs), cs), null);
  const paste = `${'filler '.repeat(900)}I taught a course on tactile sensing in 2019 at KTH. ${'more '.repeat(900)}`;
  const out = C.recallRender([{ id: 4, role: 'user', text: paste }, { id: 5, role: 'out', who: 'net', text: 'Noted.' }], ['tactile sensing']);
  assert.ok(out.includes('[row 4] Them: … ') && out.includes('course on tactile sensing in 2019 at KTH') && out.length < 1400, 'the passage, not the whole paste');
  assert.ok(out.includes('[row 5] You: Noted.'));
  // the record outlives the screen state
  const later = C.judgeState(st, { now: now + 3 * 24 * 3600e3, session: true });
  assert.equal(later.last.kind, 'none'); assert.equal(later.hist.chose.length, 1);
  assert.equal(C.judgeState(st, { now: now + 8 * 24 * 3600e3, session: true }).hist, undefined);
});

// Exercise the thread memory module against a real SQL table.
const mk = (env) => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, role TEXT, who TEXT, text TEXT); CREATE TABLE mem (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, layer TEXT, kind TEXT, node TEXT, name TEXT, rel TEXT, text TEXT, t INTEGER, ref TEXT);');
  const sql = { exec(q, ...a) { const s = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = s.all(...a); return { toArray: () => r }; } s.run(...a); return { toArray: () => [] }; } };
  const o = { env, ctx: { storage: { sql } }, _uid: 0, _tr: { held: [] } };
  const memory = new ThreadMemory(sql, () => env.RECORD_FULL === 'on', () => o._uid);
  for (const method of ['memEdge', 'memNote', 'memRead', 'memProgramme', 'threadOf']) {
    o[method] = memory[method].bind(memory);
  }
  // (11-25: the read-back lives in the module and is called as the relay calls it, no longer cut out of index.js's text)
  o.recallRead = (j, CS) => memory.recallRead(j, CS, (h) => o._tr.held.push(h));
  o.rec = (role, who, text) => sql.exec('INSERT INTO items (at, role, who, text) VALUES (?, ?, ?, ?)', 1, role, who || '', text);
  return o;
};
const seed = () => {
  const o = mk({ RECORD_FULL: 'on', SESSION_REC: 'on' });
  o.rec('user', '', 'find people on long-term memory for agents in Sydney');                      // row 1
  o.rec('out', 'net', 'A few people.');                                                            // 2
  o.rec('user', '', "tell me more about the fourth one — reminds me of my advisor's work");        // 3
  o.rec('out', 'zhaowei', 'I did my MPhil at HKUST and work on memory for LLM agents.');           // 4
  o.rec('user', '', 'who of them speaks at the Reliable Agents workshop?');                        // 5
  o.rec('out', 'net', 'Zhaowei Wang speaks there.');                                               // 6
  o.rec('user', '', 'what does Junde work on?');                                                   // 7
  o.rec('out', 'junde', 'A private memory layer for agents.');                                     // 8
  o.memEdge({ layer: 'public', kind: 'search', node: 'q:1', name: 'long-term memory for agents in Sydney', rel: 'searched', text: 'long-term memory for agents in Sydney (city=Sydney)', t: 1, ref: ['junde', 'x', 'y', 'zhaowei'] });
  o.memNote('zhaowei', 'Zhaowei Wang', 'shown', 'number 4 of the list for "long-term memory for agents in Sydney"', 1, ['q:1']);
  o.memNote('junde', 'Junde Wu', 'shown', 'number 1 of the list for "long-term memory for agents in Sydney"', 1, ['q:1']);
  o.memNote('zhaowei', 'Zhaowei Wang', 'asked', "tell me more about the fourth one — reminds me of my advisor's work", 3);
  o.memNote('zhaowei', 'Zhaowei Wang', 'answer', 'I did my MPhil at HKUST and work on memory for LLM agents.', 3);
  o._uid = 5; o.memProgramme({ related: 'people', id: 'sydney:137488' }, { info: 'In the network, of the people behind the session "Reliable Agents": Zhaowei Wang (@zhaowei), speaker', items: [{ id: 'zhaowei' }] });
  o.memNote('junde', 'Junde Wu', 'asked', 'what does Junde work on?', 7);
  o.memNote('junde', 'Junde Wu', 'answer', 'A private memory layer for agents.', 7);
  o._uid = 9;
  return o;
};
const cs = { hist: { lists: [], opened: [], knocked: [], chose: [] } };

test('three layers in one graph: an edge per thing that happened, with its row and what it touches', () => {
  const o = seed(), rows = o.ctx.storage.sql.exec('SELECT layer, kind, node, rel, t, ref FROM mem ORDER BY id').toArray();
  assert.deepEqual([...new Set(rows.map((r) => r.layer))].sort(), ['exchange', 'public']);
  const beh = rows.find((r) => r.rel === 'people in network');
  assert.deepEqual([beh.kind, beh.node, beh.t, beh.ref], ['session', 'sydney:137488', 5, '["zhaowei"]'], 'a programme look-up is a reference: the session, the row, the handles that came back');
  // off: nothing is written or read
  const off = mk({ SESSION_REC: 'on' }); off.memNote('a', 'A', 'asked', 'x', 1);
  assert.equal(off.ctx.storage.sql.exec('SELECT COUNT(*) AS n FROM mem').toArray()[0].n, 0);
  assert.equal(off.memRead(['x']).text, '');
});

test('a question is put together from the nodes it touches and one step around them', () => {
  const o = seed();
  // by a word of theirs: the person it was said about, with the search that showed them and the session they are behind
  const m = o.memRead(['advisor'], []);
  // (11-25: the searches in order lead every read, then the nodes)
  assert.ok(m.text.startsWith('Their people searches, in order, each with who it drew') && m.text.includes('\n@zhaowei (Zhaowei Wang):'));
  assert.ok(m.text.includes("- asked: tell me more about the fourth one — reminds me of my advisor's work [row 3]"));
  assert.ok(m.text.includes('One step away') && m.text.includes('search "long-term memory for agents in Sydney" [q:1]') && m.text.includes('session  [sydney:137488]'), 'the hop: the search that showed them, the session they were found behind');
  // across layers: the session named, its people in the network, and what passed with them
  const x = o.memRead(['137488', 'Reliable Agents'], []);
  assert.ok(x.text.includes('- people in network: In the network, of the people behind the session "Reliable Agents"') && x.text.includes('(with: zhaowei)'));
  assert.ok(x.text.includes('@zhaowei (Zhaowei Wang):') && x.text.includes('- asked: tell me more about the fourth one'));
});

test('what passed between them and one node is read whole, and nothing of another node is in it', () => {
  const o = seed();
  const t = o.threadOf('zhaowei');
  assert.ok(t.includes("[row 3] Them: tell me more about the fourth one") && t.includes('[row 4] @zhaowei: I did my MPhil at HKUST'));
  assert.ok(!t.includes('Junde') && !t.includes('private memory layer'), 'nothing of the exchange with Junde');
  assert.ok(o.threadOf('junde').includes('[row 8] @junde: A private memory layer for agents.') && !o.threadOf('junde').includes('HKUST'));
  // a recall question that names one person gets that thread whole
  const out = o.recallRead({ action: 'recall', refers_to: 'none', recall_terms: [], names: ['Zhaowei Wang'], subtasks: [] }, cs);
  assert.ok(out.startsWith("FROM THE CONVERSATION'S MEMORY") && out.includes('EVERYTHING THAT PASSED BETWEEN THEM AND zhaowei, in order:'));
  assert.ok(out.includes('[row 4] @zhaowei: I did my MPhil at HKUST') && !out.includes('[row 8]'));
  assert.equal(o._tr.held.at(-1).thread, 'zhaowei');
  // a question that touches several nodes: the memory and the rows, no single thread
  const multi = o.recallRead({ action: 'recall', refers_to: 'none', recall_terms: ['memory'], names: [], subtasks: [] }, cs);
  assert.ok(multi.includes('THE TURNS THEMSELVES:') && !multi.includes('EVERYTHING THAT PASSED'));
});

test('the wiring: edges are written where the state is written and where the programme is read; the answer waits for the read-back', () => {
  for (const w of ['this.memEdge({ layer: "public", kind: "search", node: qn,', 'exitDrawn.forEach((h, i) => this.memNote(h, nmOf(h), "shown",', 'rel: "condition"', 'kind: "agent", node: to,', 'rel: "chose", text: said, t: tU })', 'if (c.tool === "programme") this.memProgramme(args, r);', 'this.memNote(to, nmOf(to), "asked", said, tU); this.memNote(to, nmOf(to), "answer",', '"request sent"', '"they said", said, tU)', 'DELETE FROM people_mem; DELETE FROM mem;', 'CREATE TABLE IF NOT EXISTS mem (', 'turn: this._uid || 0, said: firstX ? text : "",', 'JUDGE_WAIT_WORDS = 1500', 'if (rr && (X.action === "recall" || X.recall_terms?.length)) { C.nudged = true;']) assert.ok(src.includes(w), w);
  assert.ok(src.includes('this.env.RECORD_FULL === "on" ? toolTrace(c.tool, args, r) :'));
});

// 11-24, testing's recheck: "the person I said I'd follow up with … paper" was judged papers and got no memory;
// "哪个最符合我一开始说的目标" read memory 0 because no word of the question stands in the goal itself
test('the read-back follows what the message leans on, not its action; what they said about themselves is in every read', () => {
  const st = C.ctxAfter(null, { now: 1e12, turn: 1, action: 'reply', reply: 'x' });
  const cs0 = C.judgeState(st, { now: 1e12, session: true });
  const j = C.parseJudge({ refers_to: 'none', action: 'papers', recall_terms: ['follow up'], self_note: '想找两位 memory benchmark 的合作者和一个实习导师' }, cs0);
  assert.deepEqual([j.action, j.recall_terms, j.self_note], ['papers', ['follow up'], '想找两位 memory benchmark 的合作者和一个实习导师']);
  assert.deepEqual(C.recallWant(j, { hist: { lists: [], chose: [{ t: 9 }] } }), { ids: [], terms: ['follow up'] }, 'the choices are pointers only for a plain recall');
  const o = seed();
  o.memEdge({ layer: 'self', kind: 'self', node: 'self', name: '', rel: 'said', text: '想找两位 memory benchmark 的合作者和一个实习导师', t: 1 });
  const m = o.memRead(['一开始说的目标'], []);
  assert.ok(m.text.startsWith('What they said about themselves, in order:\n  - 想找两位 memory benchmark 的合作者和一个实习导师 [row 1]'), 'found with no word in common');
  assert.ok(o.memRead(['advisor'], []).text.includes('What they said about themselves') && o.memRead(['advisor'], []).text.includes('@zhaowei'));
  const out = o.recallRead({ action: 'agenda', refers_to: 'none', recall_terms: ['一开始说的目标'], subtasks: [] }, cs);
  assert.ok(out.includes('想找两位 memory benchmark'), 'on an agenda question too');
  for (const w of ['(X.action === "recall" || X.refers_to === "earlier_people" || X.recall_terms?.length)', 'if (firstX && judge0?.self_note) this.memEdge({ layer: "self", kind: "self", node: "self", name: "", rel: "said",']) assert.ok(src.includes(w), w);
});

// 11-25: the recall read-back is the memory module's; the relay only hands it the turn's trace
test('the relay delegates the recall read-back to the memory module', () => {
  assert.ok(src.includes('recallRead(j, CS) { return this.#memory.recallRead(j, CS, (h) => this._tr?.held.push(h)); }'));
  assert.ok(!src.includes('SELECT id FROM items WHERE id < ? AND role != \'tool\' AND instr(lower(text), ?) > 0'), 'no copy of the query left in index.js');
  const o = mk({ RECORD_FULL: 'on' });
  o.rec('user', '', 'my goal is to find red-teaming partners'); o.rec('assistant', 'net', 'noted'); o._uid = 99;
  const out = o.recallRead({ action: 'recall', refers_to: 'none', recall_terms: ['red-teaming'], names: [], subtasks: [] }, cs);
  assert.ok(out.includes('red-teaming partners'), out.slice(0, 200));
  assert.deepEqual([o._tr.held.at(-1)?.by, o._tr.held.at(-1)?.rows >= 1], ['recallRead', true], JSON.stringify(o._tr.held));
});
