import test from 'node:test';
import assert from 'node:assert/strict';
import { live } from './support/live-modules.mjs';

const { ContactThread } = await live('index.js');

test('re-reading chat material updates the same personal source across languages', async () => {
  const saved = [];
  let digests = 0;
  const person = {
    profile: async () => ({ sourceIndex: saved }),
    replaceSource: async (source) => { saved.splice(0, saved.length, source); return { id: 'S1' }; },
    digest: async (force) => { assert.equal(force, true); digests++; },
  };
  const thread = Object.create(ContactThread.prototype);
  thread.env = { PERSON: { idFromName: (id) => id, get: (id) => { assert.equal(id, 'example'); return person; } } };
  await thread.keepOnBot('example', 'My first note.', false);
  const label = saved[0].label;
  await thread.keepOnBot('example', '我补充的内容。', true);
  assert.deepEqual(saved, [{ label, text: '我补充的内容。' }]);
  assert.equal(digests, 2);
  person.replaceSource = async () => ({ error: 'write_failed' });
  assert.deepEqual(await thread.keepOnBot('example', 'Again.', false), { error: 'write_failed' });
  assert.equal(digests, 2);
});
