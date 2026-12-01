import './log-test-context.mjs';
// 11-23, the user: "模拟身份…不要用那些模拟假人啊，你就用这些真的人去测不就好了吗？", with the 11-23 rules standing: tests reach
// no real person and write nothing on a real person's bot. A staging-only, read-only view: ask as a member.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('only in the test environment, with the ops key and as=<handle>', () => {
  assert.match(src, /const asH = env\.RELAY_ENV === "staging" && \(b\?\.as \|\| req\.headers\.get\("x-as"\)\) && authed\(req, new URL\(req\.url\), env\)/);
  assert.match(src, /async asBegin\(contact, h, standin = false\) \{\n    if \(this\.env\.RELAY_ENV !== "staging"/);
  assert.match(src, /try \{ return await runTurn\(t, onPart, onStatus\); \} finally \{ if \(asH\) await t\.asEnd\(contact\)/);
});

test('the turn asks as them, but never opens their box, takes their held requests or keeps words on their bot', () => {
  assert.match(src, /async function personOf\(env, contact\) \{\n  if \(!contact\) return null;\n  if \(typeof AS_OF !== \"undefined\" && AS_OF\.has\(String\(contact\)\)\) return AS_OF\.get\(String\(contact\)\);/);
  assert.match(src, /async function ownerOf\(env, contact\) \{\n  if \(!contact\) return null;\n  if \(typeof AS_OF !== \"undefined\" && AS_OF\.has/);
  assert.match(src, /if \(typeof AS_OF !== \"undefined\" && AS_OF\.has\(String\(contact\)\)\) return contact;\n  const h = await personOf\(env, contact\);/);
  assert.match(src, /async hHeld\(contact, onPart, o = \{\}\) \{\n    \/\/ a test view never takes the member's held requests\n    if \(this\._as\) return;/);
  assert.match(src, /async keepMark\([^)]*\) \{\n    \/\/ never in a test view \(asBegin\): nothing is kept onto the member's bot\n    if \(this\._as\) return;/);
});

test('what acts is only described, with the introduction it would point to; writes naming them are held back', async () => {
  const dry = new Function(`${src.match(/var AS_DRY = [^\n]+/)[0]}; return AS_DRY;`)();
  for (const t of ['knock', 'tell', 'share_contact', 'knock_answer', 'want', 'setup_add', 'set_reach', 'answer_cards', 'show_more']) assert.ok(dry.test(t), t);
  for (const t of ['find_people', 'ask_person', 'programme', 'status']) assert.ok(!dry.test(t), t);
  assert.match(src, /return \{ dry: true, \.\.\.referral \? \{ referral \} : \{\}, info: `TEST VIEW as @\$\{this\._as\}: \$\{tool\} was not carried out; nothing was sent or written/);
  // the KV proxy: a put or delete whose key names the member does nothing
  const RL = { store: new Map(), async put(k, v) { this.store.set(k, v); }, async delete(k) { this.store.delete(k); }, async get(k) { return this.store.get(k); } };
  const body = src.slice(src.indexOf('  async asBegin(contact, h, standin = false) {'), src.indexOf('  asEnd(contact) {'));
  const o = { env: { RELAY_ENV: 'staging', RL }, ctx: { storage: { get: async () => undefined, put: async () => {} } } };
  await new Function('AS_OF', `return ${body.trim().replace(/^async asBegin/, 'async function asBegin')}`)(new Map()).call(o, 'web-sx', 'annlee');
  await o.env.RL.put('prefs:annlee', 'x'); await o.env.RL.put('route:web-sx', 'y');
  assert.equal(RL.store.has('prefs:annlee'), false);
  assert.equal(RL.store.get('route:web-sx'), 'y');
  assert.equal(o._as, 'annlee');
});

test('the trace says whose view it was', () => {
  assert.match(src, /find: null, as: this\._as \|\| null, \.\.\.this\._standin \? \{ stand_in: true, effects: \[\] \} : \{\} \};/);
});
