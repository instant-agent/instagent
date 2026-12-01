import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownOrgWords } from '../../relink-relay/live/network/own-org.js';
import { personRules, standingOf } from '../../relink-relay/live/ctx-judge.js';

// 11-29, main for the user: an older words rule meaning one's own organisation becomes the setting, lazily, by a model
const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const kvEnv = () => { const kv = new Map(); return { kv, RL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v) } }; };

test('the model reads the words once; the verdict is kept by its words', async () => {
  const env = kvEnv(); let calls = 0;
  const decide = async () => (calls++, { ok: true, answers: { own: { noul: 0.92 } } });
  assert.equal(await ownOrgWords(env, 'own organisation', decide), true);
  assert.equal(await ownOrgWords(env, 'Own organisation', decide), true);
  assert.equal(calls, 1);
  assert.equal(env.kv.get('ownorgq:own organisation'), 'yes');
  assert.equal(await ownOrgWords(env, 'recruiters', async () => ({ ok: true, answers: { own: { noul: 0.05 } } })), false);
  assert.equal(await ownOrgWords(env, 'x', async () => ({ ok: false })), false);
  assert.equal(env.kv.get('ownorgq:x'), undefined);
});

test('lifting one words rule by its value keeps the others, also when read back from the log', () => {
  const rows = [{ add: { exclude: ['own organisation', 'recruiters'] }, words: 'no colleagues, no recruiters' }, { add: {}, drop: ['own organisation'], words: '(became the own-organisation setting)' }];
  assert.deepEqual(personRules({}, rows).standing.exclude, ['recruiters']);
  assert.equal(standingOf({ exclude: [] }), null);
});

test('converted on the turn the rules are read, and set_own_org finds an unlisted asker', () => {
  assert.match(idx, /if \(me && !this\._as && route\.ctx\?\.standing\?\.exclude\?\.length\) await this\.ownOrgConvert\(contact, me, route\)/);
  assert.match(idx, /async ownOrgConvert\(contact, me, route\) \{[\s\S]{0,1400}await setNoOrg\(this\.env, me, true, said \|\| yes\[0\]\);[\s\S]{0,400}rule: \{ add: \{\}, drop: yes, words: "\(became the own-organisation setting\)" \}/);
  assert.match(idx, /\|\| \(await selfEntry\(env, own\)\.catch\(\(\) => null\)\)\?\.affiliation \|\| ""/);
});
