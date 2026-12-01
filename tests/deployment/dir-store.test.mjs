// 11-24: the directory kept in the registry's own storage, vectors packed, so thousands of people fit and builds one
// after another never lose an entry
import test from 'node:test';
import assert from 'node:assert/strict';
import { vecPack, vecOf, entryPacked, dirFullRead, dirRows, dirPublish } from '../../relink-relay/live/dir-store.js';
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / Math.sqrt(x * y); };

test('a packed vector is small and ranks the same', () => {
  const rnd = (n) => Array.from({ length: n }, () => Math.random() * 2 - 1);
  const q = rnd(1024), vs = Array.from({ length: 30 }, () => rnd(1024));
  const packed = vs.map((v, i) => ({ handle: 'h' + i, ...vecPack(v) }));
  for (let i = 0; i < 30; i++) assert.ok(Math.abs(cos(q, vs[i]) - cos(q, vecOf(packed[i]))) < 0.01);
  assert.ok(JSON.stringify(packed[0]).length < 1500);
  assert.ok(JSON.stringify(vs[0]).length > 15000);
  const e = entryPacked({ handle: 'a', name: 'A', vec: vs[0] });
  assert.equal(e.vec, undefined);
  assert.ok(e.v8 && e.vs);
});

test('readers get vec whichever form was stored', async () => {
  const v = Array.from({ length: 8 }, (_, i) => i / 10);
  const kv = { get: async key => key === 'dir:full' ? [{ handle: 'old', vec: v }, { handle: 'new', ...vecPack(v) }] : null };
  const r = await dirFullRead({ RL: kv });
  assert.deepEqual(r[0].vec, v);
  assert.ok(Math.abs(cos(r[1].vec, v) - 1) < 1e-3);
});


test('a seed from an unreadable or empty dir:full fails and is tried again; a much smaller directory is never published (main review)', async () => {
  const store = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, b); else m.set(k, v); }, delete: async (k) => m.delete(k), list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix)).sort()) }; };
  const st = store(), kv = new Map(), env = { RL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, JSON.parse(v)) } };
  await assert.rejects(dirRows(st, env), /unreadable or empty/);
  assert.equal(st.m.has('dr-seeded'), false);
  kv.set('dir:full', [{ handle: 'a' }, { handle: 'b' }, { handle: 'c' }, { handle: 'd' }, { handle: 'e' }]);
  kv.set('dir', [{ handle: 'a' }, { handle: 'b' }, { handle: 'c' }, { handle: 'd' }, { handle: 'e' }]);
  assert.equal((await dirRows(st, env)).length, 5);
  st.m.delete('dr:a'); st.m.delete('dr:b'); st.m.delete('dr:c');
  await assert.rejects(dirPublish(st, env), /publish refused: 2 rows against 5/);
  assert.equal(kv.get('dir:full').length, 5);
});
