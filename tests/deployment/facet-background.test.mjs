import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-24, the user on junliang.neu.rip: a tap on a Knock capsule sent the card's source quote as the question. The page
// now sends a short ask and, apart from it, the facet (facet) with its own text (facet_text); the relay hands that text
// to the turn's people search as background (find's d.background, networking), never as the message.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the chat entry reads the facet text only next to a facet, capped, and keeps it for that message', () => {
  assert.ok(src.includes('if (!visitor && b?.facet && b?.facet_text) await t.bgFor(text, String(b.facet_text).slice(0, 800)).catch(() => {});'));
  assert.ok(src.includes('async bgFor(text, background) { this._bgNext = { text: String(text || ""), bg: String(background || "").trim().slice(0, 800) }; return true; }'));
});

test('it is set on each people search of that message\'s turn, and on no other message', () => {
  const a = src.indexOf('    d = exitsQ[qi];'), line = 'if (d?.action === "find" && !d.background && this._bgNext?.bg && this._bgNext.text === String(text || "")) d.background = this._bgNext.bg;', set = src.indexOf(line, a);
  assert.ok(a > 0 && set > a && set - a < 80, 'set where each exit of the turn starts, only when the text is the one it came with');

});
