// neu.rip, fixes carried over from PR 115 onto the page with the LoRA film (11-28; docs/NEURIP-UI-REVIEW.md lists them).
// The page has no module to import, so these read its source; the behaviour was walked in a browser at 375 px and 1280 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const site = new URL('../../relink-onepager/neurips-site/site/', import.meta.url);
const page = readFileSync(new URL('index.html', site), 'utf8');
const between = (a, b) => page.slice(page.indexOf(a), page.indexOf(b, page.indexOf(a)));

test('the drawing used when the main picture fails leaves out what they look for, as the main picture does', () => {
  const d = between('function drawCard(m){', 'function bdIcons(');
  assert.match(d, /var rows = \['interest', 'taste', 'skills', 'tools', 'repos'\]/);
  assert.doesNotMatch(d, /'intent'|KC\.intent|c\.k === /);
});

test('the two picture libraries are on this site, unchanged, and kept a year', () => {
  assert.doesNotMatch(page, /cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/);
  assert.match(page, /j\.src = '\/vendor\/qrcode-generator-1\.4\.4\.js'/);
  assert.match(page, /j\.src = '\/vendor\/html-to-image-1\.11\.11\.min\.js'/);
  const sha = (f) => createHash('sha256').update(readFileSync(new URL('vendor/' + f, site))).digest('hex');
  assert.equal(sha('qrcode-generator-1.4.4.js'), '18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780');
  assert.equal(sha('html-to-image-1.11.11.min.js'), '8a724976a1594d38bedd545ffb8140ccb2ecd99deb76377719a9e6cdeec3ac1e');
  assert.match(readFileSync(new URL('_headers', site), 'utf8'), /\/vendor\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
});

test('the picture is drawn ahead only for a share sheet, when the page is idle, and the settings frame waits too', () => {
  const p = between('function prepareCard(){', 'function canShareFile');
  assert.match(p, /if \(!sharesFiles\(\)\) return;/);
  assert.match(p, /idle\(function\(\)\{/);
  assert.match(page, /setTimeout\(function\(\)\{ idle\(function\(\)\{ setFrame\(\); \}, 5000\); prepareCard\(\); \}, 1200\);/);
});

test('Save LoRA waits while it draws, and a second tap starts no second drawing', () => {
  const s = between('function saveCard(m){', '/* the items keep');
  assert.match(s, /if \(sb\.getAttribute\('aria-busy'\) === 'true'\) return; sb\.setAttribute\('aria-busy', 'true'\);/);
  assert.match(s, /free\(\); giveCard\(url\);/);
  assert.match(s, /free\(\); qrLib\(\)/);
});

test('the settings page speaks the language the chat page was set to, English until one is chosen', () => {
  const ctx = readFileSync(new URL('context.html', site), 'utf8');
  assert.match(ctx, /zh = localStorage\.getItem\('nr-lang'\) === 'zh'/);
  assert.doesNotMatch(ctx, /navigator\.language/);
});

test('on a phone a list in a bubble has no second padding and is as wide as the card', () => {
  const phone = page.indexOf('@media(max-width:639px){.top{');
  const fix = page.indexOf('@media(max-width:639px){.msg.opts:not(.tstep){padding:0;max-width:100%}}');
  assert.ok(phone > 0 && fix > phone, 'the fix comes after the phone .msg rule it overrides');
});
