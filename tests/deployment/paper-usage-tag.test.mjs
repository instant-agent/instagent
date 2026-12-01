import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-29, the user on the paper agent's full-text answer: "回头看看token消耗再说": its two model calls name themselves, and
// bio-proxy keeps that name as the usage row's src (production only; staging rows stay as before)
const rd = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
test('paper agent calls carry their name; bio-proxy records it as src, never as test', async () => {
  const pa = rd('relink-relay/live/preset-agents.js'), gw = rd('bio/worker/src/model-gateway.ts');
  assert.match(pa, /200, `\$\{o\.mode === "papers" \? "paper" : "agenda"\}-more`\)\)/);
  assert.match(pa, /1200, `\$\{o\.mode === "papers" \? "paper" : "agenda"\}-write`\)/);
  // the relay passing each preset agent call's use on, and none on the test relay: ask-person.test.mjs
  assert.equal((gw.match(/bioUsage\(JSON\.stringify\(\{ \.\.\.useSrc\(req\), via: "bedrock"/g) || []).length, 2);
  assert.match(gw, /\.\.\.useSrc\(req\), via: "openrouter", model: j\.model \|\| req\.model/);
  const body = gw.slice(gw.indexOf('export function useSrc'), gw.indexOf('export function bioUsage'));
  const useSrc = new Function(`${body.replace(/export function useSrc\(req: any\): \{ src\?: string \}/, 'return function useSrc(req)')}`)();
  assert.deepEqual(useSrc({ use: 'paper-write' }), { src: 'paper-write' });
  assert.deepEqual(useSrc({ use: 'test' }), {});
  assert.deepEqual(useSrc({ use: 'x; drop' }), {});
  assert.deepEqual(useSrc({}), {});
});
