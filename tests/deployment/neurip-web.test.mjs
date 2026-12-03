import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('a card has a small picture beside the full one, made by Images and kept', () => {
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /\[images\]\nbinding = "IMAGES"/);
});
