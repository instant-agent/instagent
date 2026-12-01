// 11-29, the user in Mutual on staging: a message to a connected person was not sent and nothing showed. The page is
// given people under the name they go by and sends that name back; the connection routes did not read it back to the id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handlesSet, resolveHandle, showDeep } from '../../relink-relay/live/handles.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const pageHandles = new Function('resolveHandle', '__name', `${cut('function pageHandles(b) {', '__name(pageHandles')}\nreturn pageHandles;`)(resolveHandle, () => {});

test('what the page sends as a handle is read back to the id; its texts are left as written', () => {
  handlesSet({ shown: { 'andrewjacobsen-a421615': 'andrewjacobsen', 'danielrose-a561035': 'danielrose' }, byShown: { andrewjacobsen: 'andrewjacobsen-a421615', danielrose: 'danielrose-a561035' } });
  // what the page was given
  assert.equal(showDeep({ person: { handle: 'andrewjacobsen-a421615' } }).person.handle, 'andrewjacobsen');
  // and what it sends back
  assert.deepEqual(pageHandles({ act: 'say', handle: 'andrewjacobsen', text: 'ask andrewjacobsen about posters' }), { act: 'say', handle: 'andrewjacobsen-a421615', text: 'ask andrewjacobsen about posters' });
  assert.equal(pageHandles({ act: 'want', handle: '@DanielRose' }).handle, 'danielrose-a561035');
  assert.deepEqual(pageHandles({ gid: 'abc', handles: ['danielrose', 'someone-else', 7] }).handles, ['danielrose-a561035', 'someone-else', 7]);
  // an id, an unknown name, an id of a pair and no body at all pass as they are
  assert.equal(pageHandles({ handle: 'andrewjacobsen-a421615' }).handle, 'andrewjacobsen-a421615');
  assert.equal(pageHandles({ handle: 'simkai' }).handle, 'simkai');
  assert.equal(pageHandles({ act: 'accept', id: 'andrewjacobsen-a421615|yee' }).id, 'andrewjacobsen-a421615|yee');
  assert.deepEqual(pageHandles(null), {});
  handlesSet({});
});

test('every body the connection and get-together routes read, and the thread\'s address, go through it', () => {
  const conn = cut('async function publicConn(req, env, sub) {', 'async function gatherAct(');
  assert.equal((conn.match(/await req\.json\(\)/g) || []).length, (conn.match(/pageHandles\(await req\.json\(\)\.catch\(\(\) => \(\{\}\)\)\)/g) || []).length);
  assert.ok((conn.match(/pageHandles\(/g) || []).length >= 3);
  assert.match(conn, /resolveHandle\(String\(u\.searchParams\.get\("handle"\) \|\| ""\)\)/);
  assert.match(conn, /await handlesLoad\(env\);/);
});
