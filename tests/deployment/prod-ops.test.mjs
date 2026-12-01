// Production ops (12-01, the user: "也要创建生产环境用户"): scripts/prod-ops.mjs signs the same /i/ invitation the site reads,
// and its workflow runs only in the approver-gated "prod-ops" environment with the inputs passed as env, never inlined.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signInvite, inviteWho } from '../../scripts/prod-ops.mjs';

const KEY = 'test-key-not-real';
const site = readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
// the site's own token pattern and signature (worker.js inviteOf / inviteSig)
const RE = new RegExp(site.match(/const m = String\(token \|\| ""\)\.match\((\/\^.*?\$\/)\);/)[1].slice(1, -1));
const siteSig = async (who) => {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Buffer.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`nr-invite-v1:${who}`))).slice(0, 12)).toString('base64url');
};

test('each kind signs a token the production site accepts', async () => {
  for (const [kind, value] of [['author', '456327'], ['attendee', 'att:eed7e15f2641'], ['guest', 'Ada Lovelace 艾达'], ['handle', 'Ada-1']]) {
    const { who } = inviteWho(kind, value);
    for (const w of [who, `${who}.a1b2`]) {
      const t = signInvite(KEY, w), m = t.match(RE);
      assert.ok(m, `${kind} ${t}`);
      assert.equal(m[3], await siteSig(m[2] ? `${m[1]}.${m[2]}` : m[1]));
    }
  }
  assert.equal(Buffer.from(inviteWho('guest', 'Ada Lovelace 艾达').who.slice(1), 'base64url').toString('utf8'), 'Ada Lovelace 艾达');
  assert.equal(inviteWho('handle', '@Ada-1').who, 'hada-1');
});

test('what it refuses: the owner\'s and the network\'s addresses, malformed values', () => {
  assert.throws(() => inviteWho('handle', 'yipeng'));
  assert.throws(() => inviteWho('handle', 'www'));
  assert.throws(() => inviteWho('author', 'p123'));
  assert.throws(() => inviteWho('attendee', 'att:xyz'));
  assert.throws(() => inviteWho('guest', ''));
  assert.throws(() => inviteWho('guest', 'x'.repeat(81)));
  assert.throws(() => inviteWho('sim', 'qa-sim-0001'));
});

test('the workflow runs only for the listed actors, in the prod-ops environment, inputs as env, and never prints the key', () => {
  const wf = readFileSync(new URL('../../.github/workflows/prod-ops.yml', import.meta.url), 'utf8');
  assert.match(wf, /environment: prod-ops/);
  assert.match(wf, /ALLOWED: \$\{\{ vars\.PROD_OPS_ACTORS \|\| '101Peng' \}\}/);
  assert.ok(wf.indexOf('Who may run this') < wf.indexOf('Invite link'), 'the actor check runs first');
  assert.match(wf, /NR_INVITE_KEY: \$\{\{ secrets\.NR_INVITE_KEY \}\}/);
  for (const line of wf.split('\n').filter((l) => /^\s*run:/.test(l))) assert.doesNotMatch(line, /\$\{\{/, `inline input in: ${line}`);
  const src = readFileSync(new URL('../../scripts/prod-ops.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\$\{key\}|\$\{process\.env\.NR_INVITE_KEY\}/);
  assert.doesNotMatch(src, /console\.log\([^)]*\bkey\b/);
});
