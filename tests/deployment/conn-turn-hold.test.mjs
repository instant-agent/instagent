import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

// 11-18 review of the review: the inbox a conn turn took was kept on the Durable Object (this._connTaken), so when two
// turns of one contact interleaved and one threw, it put back the other turn's inbox and those messages showed twice
test('what a conn turn took is put back from that turn, not from the object', () => {
  assert.doesNotMatch(src, /_connTaken/);
  assert.match(src, /async connTurn\(contact, text, onPart, hold = \{\}\)/);
  assert.match(src, /hold\.taken = inbox;/);
  assert.match(src, /const hold = \{\};\n\s*const cr = await this\.connTurn\(contact, text, onPart, hold\)/);
  assert.match(src, /const taken = hold\.taken;/);
});
