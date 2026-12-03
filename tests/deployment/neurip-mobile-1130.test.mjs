import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const fn = (name) => { const i = page.indexOf('function ' + name + '('); assert.ok(i > 0, name); return page.slice(i, page.indexOf('\n  }', i) + 4); };
const L = (lang) => (zh, en) => (lang === 'zh' ? zh : en);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
test('B10: a row with a tag is echoed with its title alone', () => {
  const row = new Function('esc', 'L', fn('row') + '; return row;')(esc, L('en'));
  const h = row({ k: 'agent', t: 'BYO Agents', tag: 'Desktop', these: ['claude'] });
  // the title is the <b>'s first child, the tag its own element after it
  assert.match(h, /<b>BYO Agents<i class="otag">Desktop<\/i><\/b>/);
  assert.match(page, /if \(b\.dataset\.go\) return choose\(b\.dataset\.go, b\.querySelector\('b'\)\.firstChild\.textContent\);/);
});

// the hint of the Schedule, Papers and Posters pages' box, at a width
function hint(kind, lang, narrow) {
  let html = '';
  const document = { createElement: () => ({ setAttribute() {}, set innerHTML(v) { html = v; }, get innerHTML() { return html; } }), querySelector: () => null };
  new Function('L', 'esc', 'document', 'matchMedia', 'toFull', 'opened', fn('asPage') + '; asPage({ appendChild() {}, classList: { add() {} } }, kind);'.replace('kind', JSON.stringify(kind)))(
    L(lang), esc, document, () => ({ matches: narrow }), () => {}, () => {});
  return html.match(/placeholder="([^"]*)"/)[1].replace(/&quot;/g, '"');
}
// columns as a phone draws them: a CJK character is two
const cols = (s) => [...s].reduce((n, c) => n + (/[　-鿿＀-￯]/.test(c) ? 2 : 1), 0);

test('O16: on a phone the pages\' hints are short enough for the one-line box; wide screens keep the long ones', () => {
  for (const kind of ['agenda', 'papers', 'poster']) {
    for (const lang of ['en', 'zh']) {
      const s = hint(kind, lang, true);
      // 390 px: about 250 px of box at 17 px type, some 30 columns
      assert.ok(cols(s) <= 30, `${kind} ${lang}: ${s} (${cols(s)})`);
      assert.ok(cols(hint(kind, lang, false)) > cols(s));
    }
  }
  assert.equal(hint('agenda', 'en', true), 'e.g. "agent workshops today"');
});
