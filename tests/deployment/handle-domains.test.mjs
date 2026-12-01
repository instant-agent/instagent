import './log-test-context.mjs';
// 1.3 (11-29): a chosen handle is an address on every offered zone, so names already in use there are never handles;
// pages under neurips.bio and instagt.me sign in like neu.rip's; a browser at <handle>.and.bot goes to their page
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validIdentityWrite } from '../../relink-relay/live/identity-web.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
const NEW = ['hub', 'aie-origin', 'search', 'img', 'hk', 'send', 'rsend', 'simconn', 'cf-bounce', 'edgeonereclaim', 'option'];

test('hostnames in use are reserved on the relay and in Join', () => {
  const relay = new Function(`${src.match(/var RESERVED = [\s\S]*?\]\);/)[0]}; return RESERVED;`)();
  const joinRe = new Function(`${join.match(/const HANDLE = [^\n]+/)[0]}; return RESERVED;`)();
  for (const h of NEW) { assert.ok(relay.has(h), h); assert.ok(joinRe.test(h), h); }
  assert.ok(!relay.has('peng') && !joinRe.test('peng'), 'people\'s own addresses stay theirs');
});

test('sign-in from a person\'s page on neu.rip, insta.gent, neurips.bio and instagt.me; nowhere else', () => {
  const req = (origin) => new Request('https://relay.and.bot/self', { method: 'POST', headers: { 'x-andbot-request': '1', origin } });
  for (const o of ['https://ann.neu.rip', 'https://ann.insta.gent', 'https://ann.neurips.bio', 'https://ann.instagt.me']) assert.ok(validIdentityWrite(req(o)), o);
  for (const o of ['https://ann.neurips.bio.evil.com', 'https://evil.com', 'https://a.b.instagt.me']) assert.ok(!validIdentityWrite(req(o)), o);
});

test('a browser at <handle>.and.bot/ is sent to <handle>.neu.rip/; agents keep the A2A address', () => {
  const body = src.slice(src.indexOf('  async fetch1(req, env, ctx) {'), src.indexOf('  async route(req, env, ctx) {'));
  assert.match(body, /req\.method === "GET" && u0\.pathname === "\/" && \/text\\\/html\/i\.test\(req\.headers\.get\("accept"\) \|\| ""\) && !req\.headers\.get\("authorization"\) && !req\.headers\.get\("x-andbot-request"\) && !req\.headers\.get\("x-relay-key"\)/);
  assert.match(body, /location: `https:\/\/\$\{host\}\.neu\.rip\/`/);
  assert.ok(body.indexOf('RESERVED.has(host)) return') < body.indexOf('status: 302'), 'never for our own hostnames');
});
