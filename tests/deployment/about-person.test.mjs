import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../relink-relay/live/ctx-judge.js';

// 11-24, the user on "Tell me about Alfonso Amayuelas": an answer about one person opens with that person, the way a
// bot's answer opens with its @handle, so the line can be tapped to @ them again. The network's own answers had none.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const a = src.indexOf('function aboutOf(about, pool, me, reply) {'), b = src.indexOf('\n}\n', a);
assert.ok(a > 0 && b > a);
const aboutOf = new Function('resolveHandle', 'presetNow', `${src.slice(a, b + 2)}; return aboutOf;`)((h) => h, (h) => (h === 'neurips-agenda' ? { name: 'Agenda' } : null));
const pool = [{ handle: 'ada', name: 'Ada Lin' }, { handle: 'me', name: 'Me Myself' }, { handle: 'neurips-agenda', name: 'Agenda' }, { handle: 'archive-x', name: 'Old', kind: 'archive' }];

test('a person in reach is named by handle; someone without a bot by the name the reply says', () => {
  assert.deepEqual(aboutOf('@ada', pool, 'me', 'She works on memory.'), { handle: 'ada', name: 'Ada Lin' });
  assert.deepEqual(aboutOf('Ada Lin', pool, 'me', 'x'), { handle: 'ada', name: 'Ada Lin' }, 'a name that is someone in reach is their handle');
  assert.deepEqual(aboutOf('Alfonso Amayuelas', pool, 'me', 'Alfonso Amayuelas is a PhD student at UCSB.'), { handle: null, name: 'Alfonso Amayuelas' });
});

test('never the asker, a preset agent, an unknown handle, or a name the reply does not say', () => {
  for (const x of ['@me', '@neurips-agenda', '@archive-x', '@nobody', 'Someone Else', '', 'ab']) assert.equal(aboutOf(x, pool, 'me', 'Alfonso Amayuelas is a PhD student.'), null, x);
});

test('the line goes first on the network\'s own reply only, once, and the page gets it as a field', () => {
  assert.ok(src.includes('const ab = this.env.ABOUT_LINE === "on" && d.layer === "harness" && firstX && !partsSent && reply ? aboutOf(this._about, pool, me, reply) : null;'));
  assert.ok(src.includes('if (ab) { extra.about = ab; const line = ab.handle ? `@${ab.handle}` : ab.name; if (!reply.startsWith(line)) reply = `${line}\\n${reply}`; }'));
  assert.ok(src.includes('if (step === 0) this._about = null;'), 'reset each turn');
  assert.ok(/ABOUT_LINE = "on"/.test(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8')));
  assert.ok(/^ABOUT_LINE = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')));
});

test('after such an answer that person is what was last shown, and is in the session record', () => {
  let st = C.ctxAfter(null, { now: 1, action: 'find', query: 'x', shown: [{ handle: 'bo', name: 'Bo' }, { handle: 'ada', name: 'Ada Lin' }] });
  st = C.ctxAfter(st, { now: 2, action: 'reply', reply: '@ada\nShe works on memory.', about: { handle: 'ada', name: 'Ada Lin' } });
  assert.equal(st.last.kind, 'person'); assert.equal(st.last.items[0].handle, 'ada');
  assert.deepEqual(st.focus, { list: 'people', pick: [2] });
  assert.deepEqual(st.hist.opened.map((x) => x.handle), ['ada']);
  assert.equal(C.ctxAfter(st, { now: 3, action: 'reply', reply: 'ok' }).last.kind, 'text', 'a reply about nobody is plain text as before');
});
