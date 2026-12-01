import assert from 'node:assert/strict';

export function personScenario() {
  const handle = 'fixture-person';
  const source = {
    id: 'S1', label: 'Fixture paper', url: 'https://example.invalid/paper',
    text: 'Text from the old worker.',
  };
  const notes = { label: 'Fixture notes', url: 'https://example.invalid/notes', text: 'New fixture notes.' };
  const extension = 'Extension from the new worker.';
  const figure = { id: 'figure-one', at: '2026-11-01', title: 'Fixture figure' };
  let messageId;
  return {
    handle,
    async baseline(call) {
      await call('ingest', { handle, name: 'Fixture', sources: [source] });
      const queued = await call('ping', { why_you: ['A fixture paper'], note: 'Synthetic inbox note' });
      assert.equal(queued.queued, true);
      assert.ok(queued.id);
      messageId = queued.id;
      await call('figAdd', figure, [1]);
      assert.equal((await call('sourcesWhole'))[0].text, source.text);
    },
    async upgrade(call) {
      assert.equal((await call('mailbox'))[0].id, messageId);
      assert.equal((await call('profile')).name, 'Fixture');
      assert.equal((await call('sourcesWhole'))[0].text, source.text);
      assert.equal((await call('figList'))[0].title, figure.title);
      assert.equal((await call('extendSource', { ...source, text: extension })).extended, true);
      assert.equal((await call('addSources', [notes])).added, 1);
      await call('figUpdate', { ...figure, at: '2026-11-02', title: 'Updated figure' }, [1]);
    },
    async rollback(call) {
      assert.deepEqual((await call('sourcesWhole')).map(r => [r.id, r.text]), [
        ['S1', source.text + '\n\n' + extension], ['S2', notes.text],
      ]);
      assert.equal((await call('figList'))[0].title, 'Updated figure');
      assert.deepEqual((await call('mailbox')).map(row => row.id), [messageId]);
      assert.deepEqual((await call('profile')).sourceIndex.map(row => row.id), ['S1', 'S2']);
    },
  };
}
