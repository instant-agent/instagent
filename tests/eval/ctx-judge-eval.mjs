// Scores the context judgment alone (relink-relay/live/ctx-judge.js) against a labelled test set, so its accuracy is
// read apart from what the rest of a turn does.
//   node tests/eval/ctx-judge-eval.mjs prompts <judged.json>              → one {id, turn, system, user} per line
//   node tests/eval/ctx-judge-eval.mjs score <judged.json> <answers.jsonl> [--out report.json]
// judged.json: [{id, category, turns: [{user, state: {last: {kind, items}, filters}, judge: {refers_to, action, pick,
// filter_delta, subtasks}}]}]. answers.jsonl: {id, turn, raw} per line, raw = the model's reply to that prompt.
// The model call is left to the caller (the relay uses its router model; offline, the same model through any client).
import { readFileSync, writeFileSync } from 'node:fs';
import { judgeMessages, parseJudge } from '../../relink-relay/live/ctx-judge.js';

const [mode, setPath, ansPath] = process.argv.slice(2);
const set = JSON.parse(readFileSync(setPath, 'utf8'));
const convs = Array.isArray(set) ? set : set.conversations || [];
const rows = [];
// The state of a turn as the relay would hold it (ctxAfter), built from the labels of the turns before it, never from
// this turn's own label: the set gives only the last thing shown and the filters, so the lists shown earlier, the item
// in focus (picked or answered about last) and the last lines said are carried forward here.
const LIST = { last_people: 'people', last_agenda: 'agenda', last_paper: 'paper' };
for (const c of convs) {
  const keep = {}, recent = []; let focus = null;
  (c.turns || []).forEach((t, i) => {
    const want = t.judge || t.expected_judge, st = JSON.parse(JSON.stringify(t.state || { last: { kind: 'none', items: [] } })), k = st.last?.kind;
    // a one-item "list" that is the answer about a picked person is that person, not a new grid
    if (k === 'people' && (st.last.items || []).length === 1 && keep.people?.items?.length > 1 && focus?.list === 'people') st.last = { kind: 'person', items: st.last.items };
    else if (['people', 'agenda', 'paper'].includes(k) && (st.last.items || []).length) {
      if (JSON.stringify(keep[k]?.items) !== JSON.stringify(st.last.items) && focus?.list === k) focus = null;
      keep[k] = { items: st.last.items };
    }
    for (const kk of ['people', 'agenda', 'paper']) if (keep[kk] && st.last.kind !== kk) st[kk] = keep[kk];
    if (focus) st.focus = focus;
    if (recent.length) st.recent = recent.slice(-4);
    if (want) rows.push({ id: c.id, turn: i + 1, category: c.category || '', lang: c.lang || '', text: t.user, state: st, want });
    if (want && Array.isArray(want.pick) && want.pick.length && LIST[want.refers_to]) { const n = (keep[LIST[want.refers_to]]?.items || []).length; focus = { list: LIST[want.refers_to], pick: want.pick.map((x) => x < 0 && n ? n + 1 + x : x).filter((x) => x > 0) }; }
    recent.push(`them: ${String(t.user).slice(0, 200)}`);
  });
}

if (mode === 'prompts') {
  for (const r of rows) { const [sys, user] = judgeMessages(r.state, r.text); process.stdout.write(JSON.stringify({ id: r.id, turn: r.turn, system: sys.content, user: user.content }) + '\n'); }
} else if (mode === 'score') {
  // the reply's JSON: the whole span, else the first object that parses (a model may add a line after it)
  const loose = (raw) => { const t = String(raw || ''); const a = t.indexOf('{'), b = t.lastIndexOf('}'); try { return JSON.parse(t.slice(a, b + 1)); } catch {} for (let i = a; i >= 0; i = t.indexOf('{', i + 1)) for (let j = t.indexOf('}', i); j >= 0; j = t.indexOf('}', j + 1)) { try { const o = JSON.parse(t.slice(i, j + 1)); if (o && o.action) return o; } catch {} } return null; };
  const ans = new Map(readFileSync(ansPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((x) => [`${x.id}#${x.turn}`, x.raw]));
  // the labels' own words for the same thing (the set names fewer actions and references than the relay keeps apart)
  const act = (a) => ({ more: 'refine', cards: 'queue', knock_status: 'knock' }[a] || a), ref = (r) => ({ last_person: 'none', last_card: 'none' }[r] || r || 'none');
  // a pick on a list of one item says nothing more than the list does
  // (and "all" of a list is the list as a whole wherever nobody is singled out to be reached or opened: the set
  // writes both for "which of them …", so only knock and select keep "all" apart from none)
  const pk = (p, n, a) => n === 1 ? 'null' : p === 'all' ? (a === 'knock' || a === 'select' ? 'all' : 'null') : Array.isArray(p) && p.length ? JSON.stringify(p.map((x) => x < 0 && n ? n + 1 + x : x).sort((a, b) => a - b)) : 'null';
  // the set's conditions use free keys (status, experience, region, looking_for …) and writes "the next page" as a
  // condition, so a delta is compared by what it does: next page, adds something, lifts something
  const has = (v) => v != null && String(v) !== '' && !(Array.isArray(v) && !v.length);
  const fdOf = (d, a) => { const add = Object.entries(d?.add || {}).filter(([, v]) => has(v)).map(([k]) => k); if (a === 'more' || add.length === 1 && add[0] === 'page') return 'page'; return `${add.length ? 'add' : ''}${[].concat(d?.drop || []).length && !add.length ? 'drop' : ''}`; };
  const by = {}, miss = []; let ok = 0, okA = 0, okR = 0, okP = 0, okF = 0, nF = 0, okS = 0, none = 0;
  for (const r of rows) {
    const got = parseJudge(loose(ans.get(`${r.id}#${r.turn}`)), r.state), w = r.want;
    const n = (w.refers_to && LIST[w.refers_to] ? (r.state.last?.kind === LIST[w.refers_to] ? r.state.last : r.state[LIST[w.refers_to]])?.items?.length : r.state?.last?.items?.length) || 0;
    if (!got) none++;
    const a = !!got && act(got.action) === act(w.action), rf = !!got && ref(got.refers_to) === ref(w.refers_to), p = !!got && pk(got.pick, n, act(w.action)) === pk(w.pick, n, act(w.action));
    const isRef = act(w.action) === 'refine' && w.filter_delta, f = !isRef || !!got && fdOf(got.filter_delta, got.action) === fdOf(w.filter_delta, w.action);
    const sN = (x) => (x?.subtasks || []).length > 1 ? x.subtasks.length : 0, sOk = !!got && sN(got) === sN(w);
    const all = a && rf && p && f && sOk;
    ok += all; okA += a; okR += rf; okP += p; okS += sOk; if (isRef) { nF++; okF += f; }
    const b = by[r.category] ||= { n: 0, ok: 0 }; b.n++; b.ok += all;
    if (!all) miss.push({ id: r.id, turn: r.turn, category: r.category, text: r.text, last: r.state?.last?.kind, want: w, got, wrong: [!a && 'action', !rf && 'refers_to', !p && 'pick', !f && 'filter_delta', !sOk && 'subtasks'].filter(Boolean) });
  }
  const pct = (x, n) => n ? +(100 * x / n).toFixed(1) : null, N = rows.length;
  const rep = { turns: N, all_fields: pct(ok, N), action: pct(okA, N), refers_to: pct(okR, N), pick: pct(okP, N), filter_delta: pct(okF, nF), subtasks: pct(okS, N), unusable: none, by_category: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, { n: v.n, pct: pct(v.ok, v.n) }]).sort((x, y) => x[1].pct - y[1].pct)), misses: miss };
  const out = process.argv.indexOf('--out'); if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify(rep, null, 1));
  console.log(JSON.stringify({ ...rep, misses: miss.length }, null, 1));
} else { console.error('usage: prompts <judged.json> | score <judged.json> <answers.jsonl> [--out file]'); process.exit(2); }
