// neu.rip: someone who took a bot by typing its code in the chat stays a "guest" in /me, yet owns the bot for the relay.
// The Yusen walk (11-27): Mutual 0 in every group and no badge on an incoming knock while /api/conn and /api/viewed had the
// data, because the page loaded them only for /me's `person`. The relay says who owns a bot (/api/self: 200, or 403 no_bot).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('Mutual and Viewed load for a prepared person or a session the relay calls an owner', () => {
  assert.match(page, /if \(CONN_OFF \|\| !ME\.invited \|\| !\(ME\.person \|\| OWN\)\) return Promise\.resolve\(\);/);
  assert.match(page, /if \(VW === false \|\| !ME\.invited \|\| !\(ME\.person \|\| OWN\)\) return Promise\.resolve\(\);/);
});
test('ownership is asked of the relay on arrival and after each reply, and loads both once it is yes', () => {
  const own = page.slice(page.indexOf('function ownCheck(said)'), page.indexOf('function connLoad()'));
  assert.match(own, /fetch\(API \+ '\/self', \{ method: 'POST'/);
  assert.match(own, /OWN = true; connLoad\(\); viewedLoad\(\);/);
  assert.match(page, /else if \(ME\.invited\) ownCheck\(\);/);
  assert.match(page, /VWDUE = 1; if \(!ME\.person && !OWN\) ownCheck\(true\);/);
});
