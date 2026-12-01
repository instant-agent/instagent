import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chunkSource, wholeSources } from '../../relink-relay/live/context/sources.js';

// a prepared speaker's or organizer's bot comes into their review page whole and read (11-04, the user: every prepared
// link listed, already read, each one theirs to take out or correct)
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const roles = readFileSync(new URL('../../relink-relay/live/roles.js', import.meta.url), 'utf8');
function wholeOf(kept, rows, sourceIndex) {
  const sql = { exec: (q) => ({ toArray: () => q.includes('srctext') ? kept : rows }) };
  return wholeSources(sql, { sourceIndex });
}

test('the bot gives its sources back as the whole texts they were chunked from', async () => {
  const long = Array.from({ length: 60 }, (_, i) => `sentence ${i} about simulated agents and their memory`).join(' ');
  const sources = [
    { id: 'S1', label: 'Homepage', url: 'https://example.org/sim', text: `First paragraph, long enough to be kept as its own piece.\n\n${long}\n\nLast paragraph, long enough to be kept as its own piece.` },
    { id: 'S2', label: 'Paper', url: '', text: '## Abstract\nWe study how simulated people find each other at events.\n\n## Method\nWe simulate them with a network and measure who meets whom.' },
  ];
  const rows = sources.flatMap((s) => chunkSource(s, 'Sim Speaker')).map((p) => ({ source_id: p.sourceId, idx: p.idx, role: p.role, text: p.text }));
  const out = wholeOf([], rows, sources);
  assert.equal(out.length, 2);
  assert.equal(out[0].text, sources[0].text, 'a long paragraph cut in overlapping pieces comes back once');
  assert.equal(out[1].text, sources[1].text.replace(/\n\n## /g, '\n\n## '));
  assert.equal(out[1].url, '');
});

test('confirming a prepared speaker brings every source in read, and every link without text in to read', () => {
  assert.match(roles, /await call\("im\/prepared", \{ items: whole\.map/);
  // both ways in (the old role flow and the harness's role_confirm) bring it the same way
  assert.equal(roles.match(/await bringPrepared\(env, d, call, handle, s, seed, zh\);/g).length, 2);
  assert.ok(!roles.includes('s.links.slice(0, 5)'), 'no five-link cut');
  // their own aims and introduction are composed by the draft, never taken in again from the bot
  assert.match(roles, /const SYNTH = /);
  assert.match(src, /sources: \(env, h\) => doStub\(env\.PERSON, h\)\.sourcesWhole\(\)/);
});


test('a short tail is never dropped: it joins the piece before it, and a short text alone is its own piece', () => {
  const long = Array.from({ length: 40 }, (_, i) => `line ${i} of a long first section about simulated agents`).join('\n\n');
  const s = { id: 'S1', label: 'Notes', url: '', text: `## Intro\n${long}\n\n## End\nThanks, SIM.` };
  const parts = chunkSource(s, 'Sim Speaker');
  assert.ok(parts.some((x) => x.text.includes('Thanks, SIM.')), 'the short last section is kept');
  assert.ok(parts.every((x) => x.text.length <= 1200 + 120), 'a piece stays within its size and a short tail');
  assert.match(parts.at(-1).text, /## End\nThanks, SIM\.$/);
  // the same section's short tail joins without a heading
  const t2 = chunkSource({ id: 'S2', label: 'P', url: '', text: `${'a'.repeat(1150)}\n\n${'b'.repeat(100)}\n\nshort end.` }, 'X');
  assert.match(t2.at(-1).text, /\n\nshort end\.$/);
  assert.equal(chunkSource({ id: 'S3', label: 'T', url: '', text: 'Hi.' }, 'X').length, 1);
});

test('the whole text kept beside the chunks comes back exactly; stitched texts say so', async () => {
  const text = `## Abstract\nWe study how simulated people find each other at events.\n\n## Note\nEnd.`;
  const rows = chunkSource({ id: 'S1', label: 'Paper', url: '', text }, 'X').map((p) => ({ source_id: p.sourceId, idx: p.idx, role: p.role, text: p.text }));
  const index = [{ id: 'S1', label: 'Paper', url: '' }, { id: 'S2', label: 'Home', url: 'https://example.org/sim' }];
  rows.push(...chunkSource({ id: 'S2', label: 'Home', url: 'https://example.org/sim', text: 'A homepage long enough to be kept as its own piece of text.' }, 'X').map((p) => ({ source_id: p.sourceId, idx: p.idx, role: p.role, text: p.text })));
  const out = await wholeOf([{ source_id: 'S1', text }], rows, index);
  assert.equal(out[0].text, text);
  assert.ok(!out[0].stitched);
  assert.equal(out[1].stitched, true);
});

test('an older bot: links whose text is only stitched are read again; its builder\'s texts can be put back', () => {
  assert.match(roles, /!\(x\.stitched && x\.url\)/);
});

test('a standby record\'s links are read ahead by the join\'s reader and kept beside it for the confirm', async () => {
  const { prepRoutes } = await import('../../relink-relay/live/roles.js');
  const kv = new Map([['prep:simprep2', JSON.stringify({ name: 'SIM Prep Two', links: { github: 'https://github.com/simprep2', x: ['https://x.com/simprep2'] }, about: 'fictional' })]]);
  const env = { RL: { get: async (k, t) => kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null, put: async (k, v) => { kv.set(k, v); }, list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const calls = [];
  const d = { authed: () => true, profile: async () => null, join: async (path, body) => { calls.push([path, body]); return path === 'prep/read' ? { draft: 'd1', added: body.links.map((url) => ({ url })) } : { pending: 1, items: [{ url: 'https://github.com/simprep2', label: 'GitHub', status: 'done', text: 'repos' }, { url: 'https://x.com/simprep2', label: 'X', status: 'reading' }] }; } };
  const post = (path, body) => prepRoutes(new Request('https://relay' + path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }), env, new URL('https://relay' + path), d).then((r) => r.json());
  const r = await post('/admin/prep/simprep2/read');
  assert.deepEqual(calls[0][1].links.sort(), ['https://github.com/simprep2', 'https://x.com/simprep2']);
  assert.equal(r.draft, 'd1');
  const c = await post('/admin/prep/simprep2/collect');
  assert.deepEqual(c, { key: 'simprep2', kept: 1, reading: 1, missed: [] });
  // a link that could not be read says why
  assert.deepEqual(JSON.parse(kv.get('prepsrc:simprep2')), [{ url: 'https://github.com/simprep2', label: 'GitHub', text: 'repos' }]);
  // every standby record at once (prepsrc: is not a record)
  const all = await post('/admin/prep-read', { collect: true });
  assert.equal(all.count, 1);
  // at confirm the kept texts come in read; a standby record's key travels with what was prepared
  assert.match(roles, /const ahead = !handle && s\.prep \? \(await env\.RL\.get\(`prepsrc:\$\{s\.prep\}`, "json"\)\.catch\(\(\) => null\) \|\| \[\]\)\.filter\(\(x\) => x && x\.text && !liOut\(x\.url, who\)\)/);
  assert.ok(roles.includes('links: ownLinks(Object.values(pr.links || {}).flat(), [pr.name, pr.name_alt], pr.found_links || []), prep: role.prep'));
});

test('LinkedIn: a profile and the person\'s own posts and articles are read; company pages and others\' posts are left out (11-04)', async () => {
  const { prepRoutes, liWho, liVerdict } = await import('../../relink-relay/live/roles.js');
  const who = liWho(['https://www.linkedin.com/in/sim-five/'], ['Sim Five']);
  assert.equal(liVerdict('https://www.linkedin.com/company/sim-labs/', who), 'company');
  assert.equal(liVerdict('https://www.linkedin.com/posts/sim-five_agents-activity-1', who), 'read');
  assert.equal(liVerdict('https://www.linkedin.com/posts/other-one_agents-activity-1', who), 'check', 'read once, its author checked');
  assert.equal(liVerdict('https://www.linkedin.com/pulse/agents-at-scale-other-one', who), 'notTheirs');
  assert.equal(liVerdict('https://www.linkedin.com/pulse/agents-at-scale-sim-five', who), 'read');
  assert.equal(liVerdict('https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000002/', who), 'check');
  assert.equal(liVerdict('https://www.linkedin.com/in/sim-five/', who), null);
  // a company page listed first no longer takes LinkedIn's place; their own post stands beside the profile
  const kv = new Map([['prep:simprep5', JSON.stringify({ name: 'SIM Five', links: { linkedin: ['https://www.linkedin.com/company/sim-labs/', 'https://www.linkedin.com/in/sim-five/', 'https://www.linkedin.com/posts/sim-five_agents-activity-1', 'https://www.linkedin.com/pulse/agents-at-scale-other-one'], site: 'https://sim-labs.example/' } })]]);
  const env = { RL: { get: async (k, t) => kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null, put: async (k, v) => { kv.set(k, v); } } };
  const calls = [];
  const d = { authed: () => true, profile: async () => null, join: async (path, body) => { calls.push([path, body]); return { draft: 'd5', added: [] }; } };
  await prepRoutes(new Request('https://relay/admin/prep/simprep5/read', { method: 'POST' }), env, new URL('https://relay/admin/prep/simprep5/read'), d);
  assert.deepEqual(calls[0][1].links.sort(), ['https://sim-labs.example/', 'https://www.linkedin.com/in/sim-five/', 'https://www.linkedin.com/posts/sim-five_agents-activity-1']);
  // bringPrepared: neither a kept text from a page not theirs nor such a link goes in
  assert.ok(roles.includes('rest = (s.links || []).filter((u) => !held.has(sameLink(u)) && !liOut(u, who));'));
  assert.ok(roles.includes('.filter((x) => x && x.text && !liOut(x.url, who))'));
});

test('a LinkedIn profile found from a post confirmed theirs is kept beside the record, as found (11-04)', async () => {
  const { prepRoutes } = await import('../../relink-relay/live/roles.js');
  const kv = new Map([['prep:simprep6', JSON.stringify({ name: '张三', links: { linkedin: ['https://www.linkedin.com/posts/zhangsan-ai_agents-activity-7000000000000000003-AbCd'] } })]]);
  const env = { RL: { get: async (k, t) => kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null, put: async (k, v) => { kv.set(k, v); } } };
  const calls = [];
  const d = { authed: () => true, profile: async () => null, join: async (path, body) => { calls.push([path, body]); return path === 'prep/read' ? { draft: 'd6', added: [] } : { pending: 0, items: [{ url: body.key, status: 'done', label: 'post', text: 'x' }], found: ['https://www.linkedin.com/in/zhangsan-ai/'] }; } };
  const post = (p) => prepRoutes(new Request('https://relay' + p, { method: 'POST' }), env, new URL('https://relay' + p), d);
  await post('/admin/prep/simprep6/read');
  assert.deepEqual(calls[0][1].links, ['https://www.linkedin.com/posts/zhangsan-ai_agents-activity-7000000000000000003-AbCd'], 'the post is read once');
  await post('/admin/prep/simprep6/collect');
  const pr = JSON.parse(kv.get('prep:simprep6'));
  assert.deepEqual(pr.found_links, ['https://www.linkedin.com/in/zhangsan-ai/']);
  assert.deepEqual(Object.values(pr.links).flat().length, 1, 'not added to what they gave');
  // the next read passes it on
  await post('/admin/prep/simprep6/read');
  assert.deepEqual(calls[2][1].found, ['https://www.linkedin.com/in/zhangsan-ai/']);
});
