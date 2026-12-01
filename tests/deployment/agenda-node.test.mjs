import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROGRAM } from '../../relink-relay/live/program.js';
import { IM_NODE } from '../../relink-relay/live/network/scope.js';

// 11-26 (found in PR #69 by sakuralFA): "Agenda" in IM always answered with AIE's programme (agendaSend reads
// talks:${PROGRAM.node}), also for contacts in another node such as neurips-2026.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const a = src.indexOf('    const ag = this.env.INTERCONTEXT_NETWORK !== "off" && !(m.att || []).length && agendaAsk(');
const b = src.indexOf('return unreact();', a) + 'return unreact();'.length;
const gate = src.slice(a, b);

async function ask(stored, env = {}) {
  const sent = [];
  const self = { env, ctx: { storage: { get: async (k) => stored[k] } } };
  const run = new Function('agendaAsk', 'agendaWelcomeQuestions', 'agendaSend', 'PROGRAM', 'IM_NODE', 'unreact', 'm', 'wa',
    `return (async () => { ${gate}\nreturn "turn"; }).call(this);`);
  const out = await run.call(self, () => ({ day: 'today' }), null, async (_env, im) => { sent.push(im); return true; },
    PROGRAM, IM_NODE, () => 'agenda', { att: [], text: 'agenda', im: { kind: 'feishu' } }, false);
  return { out, sent };
}

test('the AIE agenda view answers only contacts in the AIE node', async () => {
  assert.ok(a > 0 && b > a);
  assert.equal(PROGRAM.node, 'aie-shanghai-2026');
  assert.deepEqual((await ask({ node: 'aie-shanghai-2026' })).out, 'agenda');
  assert.deepEqual((await ask({ nodes: ['aie-shanghai-2026'] })).out, 'agenda');
  // an IM contact with no node yet belongs to the IM node (AIE), as elsewhere in the thread
  assert.deepEqual((await ask({})).out, 'agenda');
  const neurips = await ask({ node: 'neurips-2026' });
  assert.equal(neurips.out, 'turn');
  assert.deepEqual(neurips.sent, []);
  assert.equal((await ask({ nodes: ['neurips-2026'] })).out, 'turn');
  assert.equal((await ask({}, { IM_NODE: 'neurips-2026' })).out, 'turn');
  assert.deepEqual(await ask({ node: PROGRAM.node }, { INTERCONTEXT_NETWORK: 'off' }), { out: 'turn', sent: [] });
});
