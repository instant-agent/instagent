import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../project-hub-mcp/worker.js';

// 11-25 (the user: "Yes, add them"): the hub's GitHub tools gave titles only, so "what did this change solve" could not
// be answered. Commit bodies on request, PR bodies, and what a q/ branch holds.
const msg = 'relay: a title\n\nWhat was seen.\nCause and fix.';
const gh = (url) => {
  const u = new URL(url);
  if (u.pathname.endsWith('/commits') && u.searchParams.get('sha') === 'main') return [{ sha: 'abcdef1234', commit: { message: msg, committer: { date: 'd' }, author: { name: 'a' } }, html_url: 'u' }];
  if (u.pathname.endsWith('/commits')) return [{ sha: '1111111999', commit: { message: 'tip one\n\nbody' } }];
  if (u.pathname.endsWith('/pulls')) return [{ number: 84, title: 'T', head: { ref: 'b' }, user: { login: 'x' }, draft: false, updated_at: 'u', merged_at: 'm', html_url: 'h', body: 'B'.repeat(2000) }, { number: 85, title: 'T2', head: { ref: 'c' }, user: { login: 'x' }, body: null }];
  if (u.pathname.includes('/compare/main...q%2Fwaiting')) return { ahead_by: 2, behind_by: 0, commits: [{ sha: 'aaaaaaa111', commit: { message: 'first\n\nx' } }, { sha: 'bbbbbbb222', commit: { message: 'second' } }] };
  if (u.pathname.includes('/compare/')) return { ahead_by: 0, behind_by: 3, commits: [] };
  if (u.pathname.endsWith('/graphql')) return { data: { repository: { refs: { totalCount: 2, pageInfo: { hasNextPage: false }, nodes: [{ name: 'waiting', target: { abbreviatedOid: 'bbbbbbb', committedDate: '2', author: { name: 'a' }, messageHeadline: 'second' } }, { name: 'done', target: { abbreviatedOid: '1111111', committedDate: '1', author: { name: 'a' }, messageHeadline: 'tip one' } }] } } } };
  throw new Error('unexpected ' + url);
};
const call = async (name, args) => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(JSON.stringify(gh(String(url))), { status: 200 });
  try {
    const r = await worker.fetch(new Request('https://hub.test/mcp', { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), { HUB_KEY: 'k', GH_TOKEN: 't', GH_REPO: 'o/r' }, { waitUntil() {} });
    const text = (await r.json()).result.content.map((c) => c.text).join('\n');
    return JSON.parse(text.slice(text.indexOf('{')));
  } finally { globalThis.fetch = real; }
};

test('github_commits: the body only when asked', async () => {
  const plain = await call('github_commits', {});
  assert.ok(!('body' in plain.commits[0]));
  const full = await call('github_commits', { with_body: true });
  assert.equal(full.commits[0].title, 'relay: a title');
  assert.equal(full.commits[0].body, 'What was seen. Cause and fix.');
});

test('pull_requests: each with its body, cut at 800', async () => {
  const r = await call('pull_requests', { state: 'closed' });
  assert.equal(r.pulls[0].body.length, 800);
  assert.equal(r.pulls[1].body, '');
});

test('release_queue: a waiting branch lists what main lacks; a merged one its last commits when asked', async () => {
  const r = await call('release_queue', { include_merged: true });
  assert.deepEqual(r.waiting_for_release[0].commits, [{ sha: 'aaaaaaa', title: 'first' }, { sha: 'bbbbbbb', title: 'second' }]);
  assert.deepEqual(r.recently_merged[0].last_commits, [{ sha: '1111111', title: 'tip one' }]);
  const q = await call('release_queue', {});
  assert.ok(!('recently_merged' in q));
});
