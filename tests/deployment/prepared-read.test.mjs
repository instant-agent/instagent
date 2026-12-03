import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkSource, wholeSources } from '../../relink-relay/live/context/sources.js';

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
