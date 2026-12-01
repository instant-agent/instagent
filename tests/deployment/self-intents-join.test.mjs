import './log-test-context.mjs';
// 4.1 (11-29): /context's Add keeps a line at once; the relay's /self writes it on the draft through andbot-join im/aims
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const w = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');

test('im/aims: claim key, the draft by handle or contact, one aim added or dropped, synced to prefs', () => {
  assert.match(w, /"im\/prefs", "im\/aims", "im\/prepared"/);
  const r = w.slice(w.indexOf('if (p === "/join/api/im/aims"'), w.indexOf('if (p === "/join/api/im/miss"'));
  assert.match(r, /req\.headers\.get\("x-claim-key"\) !== env\.CLAIM_KEY\) return json\(\{ error: "forbidden" \}, 403\)/);
  assert.match(r, /return json\(\{ error: "no_draft" \}, 404\)/);
  const m = w.slice(w.indexOf('  async aimsEdit({ add, drop } = {}, handle = "") {'), w.indexOf('  async setAgent(b) {'));
  assert.match(m, /if \(handle && meta0\.build\?\.handle !== handle\) return \{ error: "no_draft" \}/);
  assert.match(m, /if \(d\) aims = aims\.filter\(\(x\) => x\.id !== d && x\.t !== d\)/);
  assert.match(m, /!aims\.some\(\(x\) => x\.t\.toLowerCase\(\) === t\.toLowerCase\(\)\)/);
  assert.match(m, /await this\.syncPrefs\(/);
});
