import './log-test-context.mjs';
// 1.1 (11-28, the user's walk): peng.neu.rip showed peng's card while the relay session stayed qa-sim-9001's, silently.
// 1.2: simulation mode only for someone invited ("simulation mode 里只能是最新版本，不可能是这种无邀请的老版本").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const fnOf = (name) => src.slice(src.indexOf(`async function ${name}(`), src.indexOf(`__name(${name}, "${name}");`));

test('1.1: an invitation never re-points a session that is someone else\'s; it is said on /whoami', async () => {
  const body = fnOf('vouchBind');
  const vouchBind = new Function('vouchedHandle', 'ownerOf', 'projectLog', `return (${body.replace('async function vouchBind', 'async function')})`);
  const kv = new Map(), env = { RL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
  const warned = [];
  const run = (owner, invited) => vouchBind(async () => invited, async () => owner, { warn: (...a) => warned.push(a) })({}, env, 'web-abc123');
  assert.equal(await run('qa-sim-9001', 'peng'), '');
  assert.ok(!kv.has('agentof:web-abc123'), 'their box stays theirs');
  assert.equal(warned.length, 1);
  assert.equal(await run(null, 'peng'), 'peng', 'a fresh session is bound to the invited person');
  assert.equal(kv.get('agentof:web-abc123'), 'peng');
  assert.equal(await run('peng', 'peng'), 'peng');
  const who = fnOf('publicWhoami');
  assert.match(who, /invited && handle && invited !== handle \? \{ invited, other: true \} : \{\}/);
});

test('1.2: only someone invited turns simulation on; anyone else is refused and nothing is kept', () => {
  const body = fnOf('publicSim');
  const guard = body.indexOf('if (b.mode === "sim" && !h) return out({ error: "not_invited" }, 403);');
  assert.ok(guard > 0 && guard < body.indexOf('await own.simWant(b.mode === "sim");'));
});
