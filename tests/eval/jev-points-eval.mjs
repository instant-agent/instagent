// Jev's pointing question on the labelled set: the same question the relay adds to its intent call (pointsQuestion),
// asked through a worker bound to bio-proxy's LLM.decide (a local `wrangler dev --remote` worker whose fetch passes
// {state, questions} to env.BIO_LLM.decide and returns {ms, ok, answers}; guarded by an x-t header).
//   node tests/eval/jev-points-eval.mjs <judged.json> <worker url> <x-t token> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { pointsQuestions, pointsBest } from '../../relink-relay/live/ctx-judge.js';
const [setPath, url, tok, outPath] = process.argv.slice(2);
const convs = JSON.parse(readFileSync(setPath, 'utf8'));
const LIST = { last_people: 'people', last_agenda: 'agenda', last_paper: 'paper' };
const rows = [];
for (const c of convs) {
  const keep = {}, recent = []; let focus = null;
  c.turns.forEach((t, i) => {
    const want = t.judge, st = JSON.parse(JSON.stringify(t.state)), k = st.last?.kind;
    if (k === 'people' && (st.last.items || []).length === 1 && keep.people?.items?.length > 1 && focus?.list === 'people') st.last = { kind: 'person', items: st.last.items };
    else if (['people', 'agenda', 'paper'].includes(k) && (st.last.items || []).length) { if (JSON.stringify(keep[k]?.items) !== JSON.stringify(st.last.items) && focus?.list === k) focus = null; keep[k] = { items: st.last.items }; }
    for (const kk of ['people', 'agenda', 'paper']) if (keep[kk] && st.last.kind !== kk) st[kk] = keep[kk];
    if (focus) st.focus = focus;
    rows.push({ id: c.id, turn: i + 1, category: c.category, text: t.user, state: st, want, recent: recent.slice(-6) });
    if (Array.isArray(want.pick) && want.pick.length && LIST[want.refers_to]) { const n = (keep[LIST[want.refers_to]]?.items || []).length; focus = { list: LIST[want.refers_to], pick: want.pick.map((x) => x < 0 && n ? n + 1 + x : x).filter((x) => x > 0) }; }
    recent.push(`them: ${String(t.user).slice(0, 300)}`);
  });
}
const todo = rows.map((r) => ({ r, pqs: pointsQuestions(r.state) })).filter((x) => x.pqs.length);
console.error('turns', rows.length, 'with a list on screen', todo.length);
const ask = async ({ r, pqs }) => {
  const state = { setting: 'the attendee network at a tech conference, chatting with one attendee.', conversation: r.recent, ...Object.fromEntries(pqs.map((q) => [`shown_${q.key}`, q.shown])), newest_message: String(r.text).slice(0, 600) };
  const questions = Object.fromEntries(pqs.map((q) => [`points_${q.key}`, q.question]));
  for (let k = 0; k < 3; k++) { try { const j = await (await fetch(url, { method: 'POST', headers: { 'x-t': tok, 'content-type': 'application/json' }, body: JSON.stringify({ state, questions }) })).json(); if (j.ok) return j; } catch {} await new Promise((s) => setTimeout(s, 800)); }
  return null;
};
const out = []; let i = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (i < todo.length) { const x = todo[i++]; out.push({ ...x, j: await ask(x) }); } }));
const ms = []; let n = 0, fail = 0;
const T = { named: 0, namedRight: 0, wantItem: 0, gotItem: 0, wantNone: 0, falseName: 0, wantGroup: 0, groupSeen: 0 }, miss = [];
for (const x of out) {
  if (!x.j) { fail++; continue; }
  ms.push(x.j.ms); n++;
  const w = x.r.want, wl = LIST[w.refers_to], wq = x.pqs.find((q) => q.key === wl), nn = wq?.items.length || 0;
  const wp = !wq ? null : w.pick === 'all' ? wq.items.map((_, i) => i + 1) : Array.isArray(w.pick) && w.pick.length ? w.pick.map((v) => v < 0 ? nn + 1 + v : v).sort((a, b) => a - b) : [];
  const g = pointsBest(x.pqs, x.j.answers), gp = g ? [...g.pick].sort((a, b) => a - b) : [];
  const wantsItem = !!wp && wp.length > 0 && nn > 1, names = !!g && gp.length > 0;
  const right = names && wantsItem && g.list === wl && JSON.stringify(gp) === JSON.stringify(wp);
  // "all" where the label means the group as a whole is not a wrong name: nobody is singled out either way
  const groupAll = names && g.k === 'all' && wq && g.list === wl && wp.length === 0 && !['knock', 'select'].includes(w.action);
  const oneItem = names && (x.pqs.find((q) => q.key === g.list)?.items.length === 1);
  if (wantsItem) { T.wantItem++; if (right) T.gotItem++; }
  if (names && !groupAll && !oneItem) { T.named++; if (right) T.namedRight++; else miss.push({ id: x.r.id, turn: x.r.turn, text: x.r.text, want: [w.refers_to, w.action, w.pick], got: [g.list, g.k, g.pick, +g.p.toFixed(2)] }); }
  if (!wq) { T.wantNone++; if (names && !oneItem) T.falseName++; }
  if (wq && !wantsItem) { T.wantGroup++; if (g && g.list === wl) T.groupSeen++; }
  if (wantsItem && !right && !names) miss.push({ id: x.r.id, turn: x.r.turn, text: x.r.text, want: [w.refers_to, w.action, w.pick], got: 'said nothing', top: x.pqs.map((q) => Object.entries(x.j.answers?.[`points_${q.key}`]?.probabilities || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, p]) => `${q.key}.${k} ${p.toFixed(2)}`).join(' ')) });
}
writeFileSync(outPath.replace('.json', '.raw.json'), JSON.stringify(out.map((x) => ({ id: x.r.id, turn: x.r.turn, text: x.r.text, want: x.r.want, lastKind: x.r.state.last.kind, lists: x.pqs.map((q) => ({ key: q.key, n: q.items.length, focus: q.focus })), answers: x.j?.answers }))));
ms.sort((a, b) => a - b);
const pct = (a, b) => b ? +(100 * a / b).toFixed(1) : null;
const rep = { asked: n, failed_calls: fail, turns_that_name_an_item: T.wantItem, found: pct(T.gotItem, T.wantItem), jev_named_an_item: T.named, right_when_it_named: pct(T.namedRight, T.named), wrong_names: T.named - T.namedRight, turns_about_nothing_on_screen: T.wantNone, named_anyway: T.falseName, turns_about_a_list_as_a_group: T.wantGroup, seen_as_that_list: pct(T.groupSeen, T.wantGroup), ms_median: ms[Math.floor(ms.length / 2)], ms_p90: ms[Math.floor(ms.length * 0.9)], ms_max: ms.at(-1) };
writeFileSync(outPath, JSON.stringify({ ...rep, misses: miss }, null, 1));
console.log(JSON.stringify(rep, null, 1));
