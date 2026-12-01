// neu.rip Mutual, the review of 11-27: a knock to me leads with its note; after an action the sheet, the card, the counts and
// the badge agree at once; a knock is answered Accept / Later / No; event cards open on any view.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const fn = (name) => { const i = page.indexOf('function ' + name + '('); return page.slice(i, page.indexOf('\n  }', i) + 4); };
test('a Mutual tile: their note, the gathering, shared words; never a filler; the card gives keywords, its line stays in the sheet (11-29)', () => {
  const f = new Function('L', 'CLOG', fn('noteOf') + fn('linkLine0') + fn('rowLine') + 'function viaOf(){ return ""; } function sharedWords(){ return []; } return rowLine;')((a, b) => b, null);
  assert.equal(f({ conn: { id: 'k', dir: 'in', note: 'swap notes' } }), '“swap notes”');
  assert.equal(f({ card: { line: { en: 'A title' } }, conn: { id: 'k', dir: 'out' } }), '');
  assert.equal(f({}), '');
  const cw = eval('(' + page.match(/var cardWords = (function\(r\)\{[^\n]*\});/)[1] + ')');
  assert.deepEqual(cw({ card: { badges: [{ label: 'Context maps' }, { label: 'KV cache' }, { label: 'Piano' }, { label: 'More' }] } }), ['Context maps', 'KV cache', 'Piano']);
  assert.deepEqual(cw({}), []);
});
test('the sheet reads the item as it is now and offers Connect / Later on a knock to me (11-27, the user)', () => {
  assert.match(fn('personSheet0'), /var r = q\.r, it0 = r\.conn && CLOG && CLOG\.items\[r\.conn\.id\]; if \(it0\) \{ r\.conn = it0; q = \{ r: r, who: connWho\(it0\) \|\| q\.who \}; \}/);
  const b = fn('connBtns'); for (const a of ['accept', 'later']) assert.ok(b.includes('data-cact="' + a + '"'), a);
});
test('their own action redraws the list at once and lets the card change group', () => {
  assert.match(page, /if \(b\.id\) delete STICK\[b\.id\];/);
  assert.match(page, /if \(!quiet \|\| tmp\) \{ connSync\(\); connPaint\(!quiet\); \}/);
  assert.match(fn('connPaint'), /if \(!now && todo\.querySelector/);
});
test('an event card opens without a city grid', () => {
  assert.match(page, /v0 = gr && gr\.dataset\.city \|\| MYCITY\(\) \|\| 'Sydney'/);
});
