// neu.rip, the Yusen walk 11-27. P1-4: the kept conversation belongs to one relay session, and a claim by code drops the
// visitor's turns and the code bubble. P1-6: a person card has the same rows with or without a verdict.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const fn = (name) => { const i = page.indexOf('function ' + name + '('); return page.slice(i, page.indexOf('\n  }', i) + 4); };
test('turns kept by another relay session are dropped; a browser with no id yet keeps its turns once', () => {
  const src = fn('keptFor');
  const run = (store, kept, sid) => { let wel = 0; const ls = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
    const f = new Function('localStorage', 'KEEP', 'welcome', 'kept0', 'sid', 'var kept = kept0;' + src + '; keptFor(sid); return kept;');
    return [f(ls, 'nr-chat', () => { wel++; }, kept, sid), wel, store]; };
  let [k, w, st] = run({}, [{ k: 'out', t: 'hi' }], 's1'); assert.equal(k.length, 1); assert.equal(w, 0); assert.equal(st['nr-chat-s'], 's1');
  [k, w] = run({ 'nr-chat-s': 's1' }, [{ k: 'out', t: 'hi' }], 's1'); assert.equal(k.length, 1);
  [k, w] = run({ 'nr-chat-s': 's1', 'nr-chat': '[]' }, [{ k: 'out', t: 'hi' }], 's2'); assert.equal(k.length, 0); assert.equal(w, 1);
});
test('a claim by code drops what came before it and the code itself, only right after that turn', () => {
  const src = fn('keptClaimed');
  const run = (kept) => new Function('localStorage', 'KEEP', 'welcome', 'kept0', 'var kept = kept0;' + src + '; keptClaimed(); return kept;')({ setItem() {} }, 'nr-chat', () => {}, kept);
  assert.deepEqual(run([{ k: 'out', t: 'what is on now' }, { k: 'in', t: '11/20' }, { k: 'out', t: 'QS4AWQX0' }, { k: 'in', t: 'Hi Yusen' }]), [{ k: 'in', t: 'Hi Yusen' }]);
  assert.equal(run([{ k: 'out', t: 'NEURIPS' }, { k: 'in', t: 'x' }, { k: 'out', t: 'who is here' }, { k: 'in', t: 'y' }]).length, 4);
  assert.match(page, /if \(said\) keptClaimed\(\);/); assert.match(page, /ownCheck\(true\); \}/);
});
test('a card without a verdict leads with its first point, tile and open card alike', () => {
  const f = new Function(fn('pcLine') + fn('pcPts') + 'return [pcLine, pcPts];')();
  assert.equal(f[0]({ verdict: 'V', points: ['a', 'b'] }), 'V'); assert.deepEqual(f[1]({ verdict: 'V', points: ['a', 'b'] }), ['a', 'b']);
  assert.equal(f[0]({ points: ['a', 'b'] }), 'a'); assert.deepEqual(f[1]({ points: ['a', 'b'] }), ['b']);
  assert.equal(f[0]({}), '');
});
