import './log-test-context.mjs';
// 1.3 (11-28): every chosen handle is <handle>.neu.rip at once; the site builds the page from GET /a/:handle/profile
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../../relink-relay/live/agent-http-routes.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('async function personPublic('), src.indexOf('__name(personPublic, "personPublic");'));
const personPublic = new Function('photoUrl', `return (${body.replace('async function personPublic', 'async function')})`)((_e, t) => `https://img.test/${t}.jpg`);

test('the profile includes personal public fields and reads role and photo from the owner’s store', async () => {
  const env = { RL: { get: async key => ({ 'selfrole:ann': 'PhD student', 'photo:meta:ann': { token: 'tk' } })[key] } };
  const profile = await personPublic(env, 'ann', { name: 'Ann Lee', affiliation: 'MIT', city: 'Atlanta' });
  assert.deepEqual(profile, { handle: 'ann', name: 'Ann Lee', affiliation: 'MIT', role: 'PhD student',
    photo: 'https://img.test/tk.jpg', venues: ['Atlanta'], facets: { interest: [], taste: [], skills: [], tools: [] } });
});
test('a public route on the person\'s own address, as their card is', () => {
  assert.match(routes, /id: 'agent\.profile\.public', path: '\/a\/:handle\/profile', methods: \['GET'\], auth: 'public-profile'/);
});
