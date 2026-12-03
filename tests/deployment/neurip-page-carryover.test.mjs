// neu.rip, fixes carried over from PR 115 onto the page with the LoRA film (11-28; docs/NEURIP-UI-REVIEW.md lists them).
// The page has no module to import, so these read its source; the behaviour was walked in a browser at 375 px and 1280 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const site = new URL('../../relink-onepager/neurips-site/site/', import.meta.url);
const page = readFileSync(new URL('index.html', site), 'utf8');
const between = (a, b) => page.slice(page.indexOf(a), page.indexOf(b, page.indexOf(a)));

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
