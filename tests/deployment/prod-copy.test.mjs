import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8');

test('staging hands one person\'s agent state to production only through the forwarded test channel', () => {
  const s = read('testenv-http-routes.js');
  assert.match(s, /id: 'testenv\.person-dump', path: '\/testenv\/person-dump\/:handle', methods: \['POST'\], auth: 'forwarded-testenv'/);
  assert.match(s, /env\.RELAY_ENV === 'staging' && url\.pathname\.match\(\/\^\\\/testenv\\\/person-dump\\\//);
  assert.match(s, /doStub\(env\.PERSON, handle\)\.dumpAll\(\)/);
});

test('production copies from staging behind the admin key, dry unless dry: false, keeping what it had', () => {
  const s = read('admin-media-http-routes.js');
  assert.match(s, /id: 'admin\.prod-copy\.post', path: '\/admin\/prod-copy', methods: \["POST"\], auth: 'admin'/);
  assert.match(s, /p === "\/admin\/prod-copy" && env\.STAGING/);
  assert.match(s, /if \(env\.RELAY_ENV === "staging"\) return json\(\{ error: "production only" \}, 403\)/);
  assert.match(s, /dry = b\.dry !== false/);
  assert.match(s, /before = await agent\.dumpAll\(\)/);
  assert.match(s, /if \(dry\) \{ out\.push/);
  assert.match(s, /\.slice\(0, 5\)/);
});
