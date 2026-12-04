import assert from 'node:assert/strict';
import test from 'node:test';
import { handlesLoad, resolveHandle, resolveText, showText } from '../../relink-relay/live/handles.js';

test('renamed handles in text use the full configured domain', async () => {
  const map = { shown: { orchid: 'violet' }, byShown: { violet: 'orchid' } };
  await handlesLoad({ SITE_DOMAIN: 'garden.example', RL: { get: async () => map } }, true);
  assert.equal(resolveHandle('VIOLET.GARDEN.EXAMPLE'), 'orchid');
  assert.equal(resolveText('violet.garden.example and violet.garden.example.evil'),
    'orchid.garden.example and violet.garden.example.evil');
  assert.equal(showText('ORCHID.GARDEN.EXAMPLE, orchid.other.example'), 'violet.GARDEN.EXAMPLE, orchid.other.example');
});
