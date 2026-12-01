// 11-27: a second WeChat customer-service account in the same corp (neu.rip beside AIE shanghai). An account with its
// own KV imcfg:wxkf:<open_kfid> gets its own event, welcome and contacts; every other account keeps imcfg:wxkf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const __name = (f) => f;
const { wxkfCfg, wxkfIm } = new Function('__name', `${cut('async function wxkfCfg(env, kf) {', '// the contact behind a WeChat user')}; return { wxkfCfg, wxkfIm };`)(__name);
const kvEnv = (kv) => ({ WXKF_CORPID: 'ww1', WXKF_SECRET: 's', RL: { get: async (k) => kv[k] ?? null } });

test('an account with its own setup: its node, its app on the binding scope', async () => {
  const env = kvEnv({ 'imcfg:wxkf': { node: 'aie-shanghai-2026' }, 'imcfg:wxkf:wkNEU': { node: 'neurips-2026' } });
  const own = await wxkfCfg(env, 'wkNEU');
  assert.deepEqual(own, { node: 'neurips-2026', app: 'wkNEU' });
  assert.deepEqual(wxkfIm(env, 'wkNEU', 'wmU', own), { app: 'wkNEU', bindingContext: { provider: 'wxkf', scope: 'ww1:wkNEU', subject: 'wmU' } });
});

test('any other account is exactly as before', async () => {
  const env = kvEnv({ 'imcfg:wxkf': { node: 'aie-shanghai-2026' } });
  const shared = await wxkfCfg(env, 'wkAIE');
  assert.deepEqual(shared, { node: 'aie-shanghai-2026' });
  assert.deepEqual(wxkfIm(env, 'wkAIE', 'wmU', shared), { bindingContext: { provider: 'wxkf', scope: 'ww1', subject: 'wmU' } });
});

test('imContact keys and joins by the app when the im carries one', () => {
  assert.match(src, /im\.app \? `\$\{kind\}:\$\{im\.app\}:\$\{who\}` : `\$\{kind\}:\$\{who\}`/);
  assert.match(src, /env\.RL\.get\(im\.app \? `imcfg:\$\{kind\}:\$\{im\.app\}` : `imcfg:\$\{kind\}`/);
  assert.doesNotMatch(cut('async function wxkfOne(', '__name(wxkfOne'), /wxkfContact\(env, who\)/);
});
