import './log-test-context.mjs';
// 1.3 (11-28): every chosen handle is <handle>.neu.rip at once; the site builds the page from GET /a/:handle/profile
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../../relink-relay/live/agent-http-routes.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('async function personPublic('), src.indexOf('__name(personPublic, "personPublic");'));
const personPublic = new Function('readDirectorySnapshot', 'photoUrl', `return (${body.replace('async function personPublic', 'async function')})`)(async (env) => env.dir, (_e, t) => `https://img.test/${t}.jpg`);
const env = (active, items) => {
  const kv = new Map([['selfrole:ann', 'PhD student'], ['photo:meta:ann', JSON.stringify({ token: 'tk' })]]);
  let asked = '';
  return { asked: () => asked, dir: [{ handle: 'ann', city: 'Atlanta' }],
    RL: { get: async (k, t) => { const v = kv.get(k) ?? null; return t === 'json' && v ? JSON.parse(v) : v; } },
    PEOPLE_DB: { prepare: (q) => ({ bind: () => ({ first: async () => ({ active: active ? 1 : 0 }), all: async () => { asked = q; return { results: items }; } }) }) } };
};

test('a public route on the person\'s own address, as their card is', () => {
  assert.match(routes, /id: 'agent\.profile\.public', path: '\/a\/:handle\/profile', methods: \['GET'\], auth: 'public-profile'/);
  assert.match(src, /inviteOnly, flagOn, ownerOf, grantWire, crossContext, askPerson, personPublic,/);
});

test('name, institution, role, photo, venue; public facets only once they confirmed, never what they look for', async () => {
  const e = env(true, [{ dim: 'interest', text: 'world models' }, { dim: 'taste', text: 'bouldering' }, { dim: 'tools', text: 'JAX' }]);
  const r = await personPublic(e, 'ann', { name: 'Ann Lee', affiliation: 'MIT' });
  assert.deepEqual(r, { handle: 'ann', name: 'Ann Lee', affiliation: 'MIT', role: 'PhD student', photo: 'https://img.test/tk.jpg', venues: ['Atlanta'],
    facets: { interest: [{ en: 'world models' }], taste: [{ en: 'bouldering' }], skills: [], tools: [{ en: 'JAX' }] } });
  assert.match(e.asked(), /visibility = 'public' AND dim IN \('interest', 'taste', 'skills', 'tools'\)/);
  assert.doesNotMatch(e.asked(), /intent/);
  const pre = await personPublic(env(false, [{ dim: 'interest', text: 'x' }]), 'ann', { name: 'Ann Lee' });
  assert.deepEqual(pre.facets, { interest: [], taste: [], skills: [], tools: [] }, 'prebuilt or unconfirmed: their name only');
});
