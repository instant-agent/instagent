import assert from 'node:assert/strict';

export function talkScenario() {
  const talk = {
    id: 'fixture-poll', node: 'fixture-event', title: 'Fixture poll',
    start: '2026-11-24T12:00:00Z', poll: { q: 'Which session?', options: ['Alpha', 'Beta'] },
  };
  const url = 'https://relay.test/talk/' + talk.id;

  async function poll(worker, choice) {
    if (choice === undefined) return worker.fetch(url);
    return worker.fetch(url + '/vote', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contact: 'web-fixturea', o: choice }),
    });
  }

  async function expectCounts(response, alpha, beta) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      id: talk.id, title: talk.title, speaker: null, start: talk.start, room: null,
      poll: {
        q: talk.poll.q, total: alpha + beta,
        options: [
          { text: 'Alpha', n: alpha, per: alpha ? { web: alpha } : {} },
          { text: 'Beta', n: beta, per: beta ? { web: beta } : {} },
        ],
      },
      comments: { n: 0, recent: [] },
    });
  }

  return {
    async seed(kv) {
      await kv.put('talk:' + talk.id, JSON.stringify(talk));
    },
    async baseline(worker) {
      await expectCounts(await poll(worker), 0, 0);
      await expectCounts(await poll(worker, 0), 1, 0);
      await expectCounts(await poll(worker, 0), 1, 0);
    },
    async upgrade(worker) {
      await expectCounts(await poll(worker), 1, 0);
      const invalid = await poll(worker, 2);
      assert.equal(invalid.status, 400);
      assert.deepEqual(await invalid.json(), { error: 'bad_request' });
      await expectCounts(await poll(worker, 1), 0, 1);
      await expectCounts(await poll(worker, 1), 0, 1);
    },
    async rollback(worker) {
      await expectCounts(await poll(worker), 0, 1);
      await expectCounts(await poll(worker, 1), 0, 1);
      await expectCounts(await poll(worker, 0), 1, 0);
    },
  };
}
