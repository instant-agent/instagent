// search.neu.rip on a phone (11-30, O19): the name "a network search" in the top bar broke in two once Internal's bold label
// took the room. The rules that keep it one line: the name never shrinks or wraps; under 640 px the switch gives up padding;
// under 370 px the word "search" goes. Measured in a 390 px browser: 149 + 134 + 39 px and two 8 px gaps in 358 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../neurip-search/page.html', import.meta.url), 'utf8');
const css = page.slice(page.indexOf('<style>'), page.indexOf('</style>'));

test('O19: the top bar name stays one line on a phone in either mode', () => {
  assert.match(css, /\.top \.nm,\.seg button\{white-space:nowrap\}\.top \.nm\{flex:0 0 auto\}/);
  assert.match(css, /@media \(max-width:640px\)\{\.top\{gap:8px\}\.seg button\{padding:4px 10px\}\}/);
  assert.match(css, /@media \(max-width:369px\)\{\.top \.nm span\{display:none\}\}/);
  // the pressed (Internal by default) label is the bold one; the rules above come after it, so they hold for both modes
  assert.ok(css.indexOf('.seg button[aria-pressed="true"]') < css.indexOf('.top .nm,.seg button{white-space:nowrap}'));
});
