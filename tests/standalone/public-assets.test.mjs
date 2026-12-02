import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { NODE_DEFAULT, nodeMembersEditNow, ownBotIn } from '../../relink-relay/live/network/scope.js';

test('the public tree excludes real profile data and private corpus', () => {
  for (const path of [
    'bio/worker/src/fallback-kb.ts',
    'relink-onepager/neurips-site/data/person_draft.sql',
    'relink-onepager/neurips-site/site/icons/wechat-qr.png',
    'relink-onepager/neurips-site/site/official/phone-scroll.mp4',
  ]) {
    assert.equal(existsSync(new URL('../../' + path, import.meta.url)), false, path);
  }
});

test('legacy directory records confer ownership only after an explicit claim', async () => {
  const values = new Map([['dir', [{ handle: 'sample-reader' }, { handle: 'sample-member' }]]]);
  const saved = new Map();
  const RL = {
    async get(key) { return values.get(key); },
    async put(key, value) { values.set(key, JSON.parse(value)); },
    async list() { return { keys: [] }; },
  };
  const storage = {
    async get(key) { return saved.get(key); },
    async put(key, value) {
      if (typeof key === 'string') saved.set(key, value);
      else for (const [k, v] of Object.entries(key)) saved.set(k, v);
    },
    async list({ prefix }) { return new Map([...saved].filter(([k]) => k.startsWith(prefix))); },
  };
  const rows = await nodeMembersEditNow(storage, { RL }, NODE_DEFAULT, [
    { handle: 'sample-member', status: 'claimed' },
  ], []);
  const ns = { ids: [NODE_DEFAULT], members: { [NODE_DEFAULT]: new Map(rows.map(row => [row.handle, row])) } };
  assert.equal(ownBotIn(ns, 'sample-reader'), false);
  assert.equal(ownBotIn(ns, 'sample-member'), true);
  assert.equal(ownBotIn(ns, 'sample-unknown'), false);
});
