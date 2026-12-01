import test from 'node:test';
import { deckPage } from '../../relink-relay/live/instant/card-pages.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import gate from '../../relink-onepager/relink-gate/worker.js';
import { normalizeRelayRequest } from '../../relink-relay/live/http-routing.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('onepager.and.bot sends every request to the same path on instagent.network, no question', async () => {
  const env = { GATE_ANSWERS: 'x' };
  let r = await gate.fetch(new Request('https://onepager.and.bot/d/abc123?a=1'), env);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), 'https://instagent.network/d/abc123?a=1');
  r = await gate.fetch(new Request('https://onepager.and.bot/'), env);
  assert.equal(r.headers.get('location'), 'https://instagent.network/');
  r = await gate.fetch(new Request('https://onepager.and.bot/md/x', { method: 'POST', body: '{}' }), env);
  assert.equal(r.status, 308);
  // the other gated hosts still ask
  r = await gate.fetch(new Request('https://relink.and.bot/'), { ...env, DECK: { fetch: () => new Response('deck') } });
  assert.notEqual(r.status, 301);
});

test('onepager.and.bot/api/* is served in place, so a webhook set before the move keeps its Authorization header', async () => {
  let seen = null;
  const env = { GATE_ANSWERS: 'x', ONEPAGER: { fetch: (r) => { seen = r; return new Response('ok'); } } };
  const r = await gate.fetch(new Request('https://onepager.and.bot/api/loop', { method: 'POST', body: '{}', headers: { authorization: 'secret', 'content-type': 'application/json' } }), env);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'ok');
  assert.equal(seen.headers.get('authorization'), 'secret');
  assert.equal(new URL(seen.url).pathname, '/api/loop');
});

// LoopMessage's webhook is https://instagent.network/api/loop since 11-23 (onepager.and.bot/api/loop before): the gate
// passes it without the question and relink-onepager hands it to the relay's /loop with the Authorization header kept
test('instagent.network/api/loop reaches the relay /loop with its Authorization header', async () => {
  const onepager = (await import('../../relink-onepager/worker.js')).default;
  let seen = null;
  const RELAY = { fetch: (r) => { seen = r; return new Response('ok'); } };
  const env = { GATE_ANSWERS: 'x', ONEPAGER: { fetch: (r) => onepager.fetch(r, { RELAY, BRIDGE_KEY: 'b' }) } };
  for (const host of ['instagent.network', 'onepager.and.bot']) {
    seen = null;
    const r = await gate.fetch(new Request(`https://${host}/api/loop`, { method: 'POST', body: '{"event":"x"}', headers: { authorization: 'secret', 'content-type': 'application/json' } }), env);
    assert.equal(r.status, 200, host);
    assert.equal(new URL(seen.url).pathname, '/loop', host);
    assert.equal(seen.headers.get('authorization'), 'secret', host);
    assert.equal(await seen.text(), '{"event":"x"}', host);
  }
});

test('instagent.network sits behind the question on relink-gate, never on relink-onepager itself', async () => {
  const w = read('relink-onepager/wrangler.toml'), g = read('relink-onepager/relink-gate/wrangler.toml');
  assert.doesNotMatch(w, /custom_domain = true/);
  assert.match(g, /pattern = "instagent\.network"\ncustom_domain = true/);
  assert.match(g, /pattern = "www\.instagent\.network"\ncustom_domain = true/);
  const env = { GATE_ANSWERS: 'x', ONEPAGER: { fetch: () => new Response('site') } };
  let r = await gate.fetch(new Request('https://instagent.network/'), env);
  assert.notEqual(await r.text(), 'site');
  r = await gate.fetch(new Request('https://instagent.network/api/chat', { method: 'POST', body: '{}' }), env);
  assert.equal(await r.text(), 'site');
  r = await gate.fetch(new Request('https://instagent.network/d/abc'), env);
  assert.equal(await r.text(), 'site');
});

test('new links, fonts and renders point at instagent.network', async () => {
  for (const p of ['relink-relay/live/index.js', 'relink-relay/live/conncard.js', 'card-render/index.js']) assert.doesNotMatch(read(p), /https:\/\/onepager\.and\.bot/, p);
  const page = deckPage({ cards: [] }, 'abcdef012345');
  assert.match(page.headers.get('content-security-policy'), /font-src 'self' https:\/\/instagent\.network/);
  assert.doesNotMatch(await page.text(), /https:\/\/onepager\.and\.bot/);
});

test('api.and.bot/relay/* is the relay and api.and.bot/join/api/* is andbot-join; bio-proxy keeps the rest', () => {
  assert.equal(normalizeRelayRequest(new Request('https://api.and.bot/relay/chat')).url, 'https://relay.and.bot/chat');
  assert.equal(normalizeRelayRequest(new Request('https://api.and.bot/relay')).url, 'https://relay.and.bot/');
  assert.equal(normalizeRelayRequest(new Request('https://api.and.bot/v1/models')).url, 'https://api.and.bot/v1/models');
  assert.match(read('relink-relay/live/wrangler.toml'), /pattern = "api\.and\.bot\/relay\/\*"\nzone_name = "and\.bot"/);
  assert.match(read('andbot-join/wrangler.toml'), /pattern = "api\.and\.bot\/join\/api\/\*"\nzone_name = "and\.bot"/);
  assert.match(read('bio/worker/wrangler.toml'), /pattern = "api\.and\.bot\/\*"/);
  // staging configs get none of it
  assert.doesNotMatch(read('relink-relay/live/wrangler.staging.toml'), /api\.and\.bot/);
  assert.doesNotMatch(read('andbot-join/wrangler.staging.toml'), /api\.and\.bot/);
});

test('the WeChat callback hostname routes to the production Relay through the and.bot SaaS zone', () => {
  const production = read('relink-relay/live/wrangler.toml');
  assert.match(production, /\[\[routes\]\]\npattern = "relay\.digiturbo\.cn\/\*"\nzone_name = "and\.bot"/);
  assert.doesNotMatch(read('relink-relay/live/wrangler.staging.toml'), /relay\.digiturbo\.cn/);
});

test('insta.gent is the same site behind the same question', async () => {
  const g = read('relink-onepager/relink-gate/wrangler.toml');
  assert.match(g, /pattern = "insta\.gent"\ncustom_domain = true/);
  assert.match(g, /pattern = "www\.insta\.gent"\ncustom_domain = true/);
  const env = { GATE_ANSWERS: 'x', ONEPAGER: { fetch: () => new Response('site') } };
  let r = await gate.fetch(new Request('https://insta.gent/'), env);
  assert.notEqual(await r.text(), 'site');
  r = await gate.fetch(new Request('https://insta.gent/api/chat', { method: 'POST', body: '{}' }), env);
  assert.equal(await r.text(), 'site');
});

test('insta.moi is the same site behind the same question', async () => {
  const g = read('relink-onepager/relink-gate/wrangler.toml');
  assert.match(g, /pattern = "insta\.moi"\ncustom_domain = true/);
  assert.match(g, /pattern = "www\.insta\.moi"\ncustom_domain = true/);
  const env = { GATE_ANSWERS: 'x', ONEPAGER: { fetch: () => new Response('site') } };
  for (const h of ['insta.moi', 'www.insta.moi']) {
    let r = await gate.fetch(new Request(`https://${h}/`), env);
    assert.notEqual(await r.text(), 'site');
    r = await gate.fetch(new Request(`https://${h}/d/x`), env);
    assert.equal(await r.text(), 'site');
  }
});
