import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceRoutes } from '../../relink-relay/live/context/source-routes.js';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';

// 11-26, found in PR #69 by sakuralFA: addSources dropped every source without a url, so text typed in Join after the
// build never reached the bot. A Join item now carries its own key (source_key "<draft>:<item>"): taken without a url,
// matched (not added again) on a retry, and a removal with only_if_present touches nothing the bot does not hold.
// The real class runs over SQLite (support/person-agent-harness.mjs), as in material-ingest.test.mjs.
const agent = async (t) => {
  const { a, kv } = await harnessAgent(t, {});
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [{ id: 'S1', label: 'home', url: 'https://example.org/home', text: 'Own page.' }] });
  return { a, kv };
};
const KEY = '0123456789abcdef:7';
const typed = (text, extra = {}) => ({ label: 'notes', url: '', source_key: KEY, text, role: 'self', open: 'ask', ...extra });

test('text with no url is taken by its key, and a retry of it is matched, not added twice', async (t) => {
  const { a, kv } = await agent(t);
  assert.deepEqual(await a.addSources([typed('Typed after the build.')]), { added: 1, chunks: 1, ids: ['S2'] });
  assert.deepEqual(await a.addSources([typed('Typed after the build.')]), { added: 0, chunks: 0, matched: 1 });
  assert.deepEqual(kv.get('profile').sourceIndex.map((s) => [s.id, s.url, s.source_key]), [['S1', 'https://example.org/home', undefined], ['S2', '', KEY]]);
  assert.deepEqual((await a.sourcesWhole()).map((s) => s.text), ['Own page.', 'Typed after the build.']);
  // a source with neither url nor key is still left out, and a known url still counts as held
  assert.deepEqual(await a.addSources([{ label: 'loose', text: 'No url, no key.' }, { label: 'home again', url: 'https://example.org/home', text: 'Again.' }]), { added: 0, chunks: 0, matched: 1 });
});

test('a keyed replace finds its own source; only_if_present leaves an absent one alone', async (t) => {
  const { a, kv } = await agent(t);
  assert.deepEqual(await a.replaceSource(typed('(They removed this document.)', { only_if_present: true })), { skipped: true });
  assert.equal(kv.get('profile').sourceIndex.length, 1);
  await a.addSources([typed('Typed after the build.')]);
  // another source under the same label is not the one replaced
  await a.addSources([{ label: 'notes', url: '', source_key: 'other:1', text: 'Other notes.' }]);
  const r = await a.replaceSource(typed('(They removed this document.)', { only_if_present: true }));
  assert.equal(r.id, 'S2'); assert.equal(r.replaced, true);
  assert.deepEqual((await a.sourcesWhole()).map((s) => [s.id, s.text]), [['S1', 'Own page.'], ['S2', '(They removed this document.)'], ['S3', 'Other notes.']]);
});

test('the source routes refresh the directory for a keyed retry and not for a skipped removal', async () => {
  const published = [];
  const run = async (path, payload, result) => {
    const person = () => ({ addSources: async () => result, replaceSource: async () => result, profile: async () => ({ name: 'P' }), digest: async () => ({ blurb: '', summary: '' }) });
    await sourceRoutes(new Request('https://relay' + path, { method: 'POST', body: JSON.stringify(payload) }), new URL('https://relay' + path), { person, publish: async (row) => published.push(row.handle), json: (x) => x }, { admin: () => null });
  };
  await run('/admin/sources/p1', { sources: [typed('x')] }, { added: 0, chunks: 0, matched: 1 });
  await run('/admin/sources/p2', { sources: [{ label: 'l', url: 'https://example.org/x', text: 'x' }] }, { added: 0, chunks: 0, matched: 1 });
  await run('/admin/sources/p3/replace', { source: typed('x', { only_if_present: true }) }, { skipped: true });
  await run('/admin/sources/p4/replace', { source: typed('x') }, { id: 'S2', replaced: true, chunks: 1 });
  assert.deepEqual(published, ['p1', 'p4']);
});
