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
