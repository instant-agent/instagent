import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = (f) => readFileSync(new URL(`../../relink-onepager/neurips-site/${f}`, import.meta.url), 'utf8');

test('neu.rip reaches the Join of the browser\'s environment: production for a production browser, staging for /t/', () => {
  const w = site('worker.js');
  assert.match(w, /const joinOf = \(req, env\) => \(testenvOf\(req, env\) \|\| !env\.JOIN\) \? env\.STAGING_JOIN : env\.JOIN;/);
  assert.doesNotMatch(w, /env\.STAGING_JOIN\.fetch\(/, 'no call goes to the test Join unconditionally');
  assert.match(w, /await joinOf\(req, env\)\.fetch\(forwarded\)/);
  assert.match(w, /await joinOf\(req, env\)\.fetch\(new Request\("https:\/\/join\/join\/api\/adopt"/);
  assert.match(site('wrangler.toml'), /binding = "JOIN"\nservice = "andbot-join"/);
});

test('production Join sends a NeurIPS draft to neu.rip\'s review page', () => {
  const t = readFileSync(new URL('../../andbot-join/wrangler.toml', import.meta.url), 'utf8');
  assert.match(t, /^REVIEW_URLS = '\{"neurips-2026":"https:\/\/www\.neu\.rip\/join\/review"\}'$/m);
});
