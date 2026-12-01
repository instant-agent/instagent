// 11-30: the one-time owner link is made only in the owner's own private chat (main's review of #353)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownerLinkFor } from '../../relink-relay/live/context/owner-link.js';

const kv = (owner) => { const m = new Map([['ownerc:peng', owner]]); return { m, RL: { async get(k) { return m.get(k) ?? null; }, async put(k, v, o) { m.set(k, v); m.set(k + '#ttl', o?.expirationTtl); } } }; };
const own = 'https://peng.neu.rip/context', priv = { kind: 'loop', bindingContext: { provider: 'imessage' } };

test('the owner, one to one, on their bound contact: a link that is spent once, 15 minutes, test env marked', async () => {
  const k = kv('web-l905ab1f79530eb'), env = { RL: k.RL, RELAY_ENV: 'staging' };
  const r = await ownerLinkFor(env, { me: 'peng', contact: 'web-l905ab1f79530eb', own, im: priv });
  const m = r.link.match(/^https:\/\/peng\.neu\.rip\/o\/t([a-f0-9]{24})$/);
  assert.ok(m);
  assert.equal(JSON.parse(k.m.get('ownlink:' + m[1])).h, 'peng');
  assert.equal(k.m.get('ownlink:' + m[1] + '#ttl'), 900);
});

test('a group (no private proof): no link', async () => {
  const k = kv('web-l905ab1f79530eb');
  assert.deepEqual(await ownerLinkFor({ RL: k.RL }, { me: 'peng', contact: 'web-l905ab1f79530eb', own, im: { kind: 'feishu', chat: 'oc_group' } }), { elsewhere: true });
  assert.equal([...k.m.keys()].some((x) => x.startsWith('ownlink:')), false);
});

test('a private chat that is not the owner contact: no link', async () => {
  const k = kv('web-l905ab1f79530eb');
  assert.deepEqual(await ownerLinkFor({ RL: k.RL }, { me: 'peng', contact: 'web-fother000000', own, im: priv }), { elsewhere: true });
  assert.equal([...k.m.keys()].some((x) => x.startsWith('ownlink:')), false);
});

test('the web chat (no IM message): never a link', async () => {
  const k = kv('web-s123456789abc');
  assert.deepEqual(await ownerLinkFor({ RL: k.RL }, { me: 'peng', contact: 'web-s123456789abc', own, im: null }), {});
});
