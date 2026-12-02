import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reviewMarkdown, parseReviewMarkdown } from '../../andbot-join/site/join/review.mjs';

// the handle on the review page is theirs (11-05, the user: "handle 里面不要有这种自己给人家预填的，导致人家改不了"): the
// Markdown view's stand-in for a handle not picked yet is read back as no handle and leaves the name alone, and the
// page's handle field stays an editable input until the build (or a prepared bot's claim) fixes it.
const view = (o = {}) => ({ lang: 'zh', handle: '', name: 'Mingke Luo', aims: [], lanes: {}, prefs: {}, data: { docs: [] }, ...o });

test('the heading with no handle yet reads back as no handle and the name as it is', () => {
  for (const lang of ['zh', 'en']) {
    const v = view({ lang });
    const md = reviewMarkdown(v);
    assert.match(md.split('\n')[0], lang === 'zh' ? /^# @（你的 handle）（Mingke Luo）$/ : /^# @\(your handle\) \(Mingke Luo\)$/);
    const parsed = parseReviewMarkdown(md, v);
    assert.equal(parsed.handle, '');
    assert.equal(parsed.name, 'Mingke Luo');
  }
});

test('a handle typed into the heading is theirs', () => {
  const v = view();
  const parsed = parseReviewMarkdown(reviewMarkdown(v).replace('@（你的 handle）', '@mingke'), v);
  assert.equal(parsed.handle, 'mingke');
  assert.equal(parsed.name, 'Mingke Luo');
});

test('the handle field is an input before the build, and nothing is put in it but what the draft holds', async () => {
  const src = await readFile(new URL('../../andbot-join/site/join/review.mjs', import.meta.url), 'utf8');
  assert.match(src, /state\.handle = data\.handle \|\| data\.build\?\.handle \|\| '';/);
  assert.match(src, /const handleOpen = \(\) => !state\.data\?\.build \|\| state\.data\.build\.state === 'failed';/);
  assert.match(src, /<input id="review-handle" class="handle-input" maxlength="24" value="\$\{attr\(view\.handle\)\}"/);
});
