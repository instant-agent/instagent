import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// someone who told us about themselves goes live without the review page (11-05, the user: "现在有一些用户可能没有进去点
// review 页面，但其实只要他介绍过自己（只要不是啥都没说），就把他的 bot 给建好，然后就可以给他匹配、给他推人了")
const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
const relay = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the reading-done notice builds the bot when there is material of their own and a name or handle', () => {
  assert.match(join, /if \(\(await this\.autoConfirm\(\)\)\?\.ok\) \{ await this\.imNoticed\(done\); return; \}\n    const t = await this\.reviewToken\(\);/);
  const at = join.indexOf('  async autoConfirm() {'), body = join.slice(at, join.indexOf('  async chatConfirm() {', at));
  assert.match(body, /if \(!meta \|\| meta\.deleted \|\| meta\.build \|\| meta\.reviewed \|\| !meta\.contact\) return null;/);
  assert.match(body, /if \(!items\.some\(\(x\) => x\.status === "done" && !x\.by\)\) return null;/);
  assert.match(body, /meta\.role\?\.handle \|\| meta\.buildWanted\?\.handle \|\| meta\.handleWish \|\| \(String\(meta\.name \|\| ""\)\.trim\(\) \? await this\.freeHandle/);
  assert.match(body, /if \(!handle \|\| \/\^p\[0-9a-f\]\{6\}\$\/\.test\(handle\)\) return null;/);
  assert.match(body, /lanes: \(await this\.ctx\.storage\.get\("lanes"\)\) \|\| \{\} \}, null\);/);
});

test('the live message names the handle, says it can change, and gives the page with edit.md; backfill by contact', () => {
  assert.match(join, /if \(meta\.autoConfirm \|\| !meta\.reviewed\) \{ const t = await this\.reviewToken\(\);[^\n]*你的 bot 是 @\$\{b\.handle\}，handle 想换随时跟我说[^\n]*edit\.md/);
  assert.match(join, /b\.auto === true \? await stub\.autoConfirm\(\) \|\| \{ error: "not_yet" \} : await stub\.chatConfirm\(\)/);
});

test('more about themselves once live goes onto the bot in their own words', () => {
  assert.match(relay, /if \(C\.me && tool === "setup_add"\) \{[\s\S]{0,300}this\.rekeepOwn\(contact\)\.catch/);
  assert.match(relay, /the link\(s\) cannot be read into a live bot yet: say so plainly/);
});
