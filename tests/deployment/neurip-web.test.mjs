import { moreHint } from '../../relink-relay/live/network/discovery.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NODE_PLUGINS } from '../../relink-relay/live/node-config.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

// 11-23 (neu.rip on a phone): a card's thumbnail for the grid, and no app or asking lines where the event's page shows them
test('a card has a small picture beside the full one, made by Images and kept', () => {
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /\[images\]\nbinding = "IMAGES"/);
});

test('an event whose page guides people gets no chat-app line and no "name anyone" hint', () => {
  assert.equal(NODE_PLUGINS['neurips-2026'].pageGuides, true);
  assert.ok(!NODE_PLUGINS['aie-shanghai-2026'].pageGuides);
  assert.match(src, /if \(await this\.pageGuides\?\.\(contact\)\) return null;/);
  assert.equal(moreHint(0, false, true), '');
  assert.equal(moreHint(6, false, true), '\n\n6 more also fit; just say if you want to see them.');
  assert.match(moreHint(0, false), /Name anyone/);
});
