// www.neu.rip/terms (11-28, task 4.3): the terms behind the checkbox on /context. The page and what the relay answers
// from when asked about the service (node-config.js, neurips-2026 about) say the same things, and neither says AIE's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nodeConf } from '../../relink-relay/live/node-config.js';
import { aboutOther } from '../../relink-relay/live/service-info.js';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/terms.html', import.meta.url), 'utf8');
const card = (id) => html.slice(html.indexOf(`<div class="card" id="${id}"`), html.indexOf('</div>', html.indexOf(`<div class="card" id="${id}"`))).replace(/<[^>]+>/g, '');
const en = card('en');

test('six points, English only, and the words of the checkbox', () => {
  assert.equal((html.match(/<li>/g) || []).length, 6);
  assert.doesNotMatch(html.replace(/\/\*[^]*?\*\//g, ''), /[\u3400-\u9fff]|id="zh"|nr-lang/);
  assert.match(en, /By ticking "I have read and agree"/);
});

test('the page says what the user set for NeurIPS', () => {
  for (const k of ['instagent, a community project of agent developers', 'for the authors and attendees of NeurIPS 2026', 'not operated for profit', 'not affiliated with NeurIPS', 'free for at least 3 months', 'stored on Cloudflare', 'encrypted in transit', 'deleted at any time, during the conference or after', 'kept when the conference ends']) assert.ok(en.includes(k), 'en: ' + k);
  // never AIE Shanghai's terms, and never "built for the conference"
  for (const t of [en]) assert.doesNotMatch(t, /72|AIE|aie\.and\.bot|and\.bot|独立开发者|independent developer|built for NeurIPS|为 NeurIPS 2026 搭建|为会议搭建/);
});

test('the relay answers from the same points and links to this page', () => {
  const a = aboutOther(nodeConf('neurips-2026'));
  for (const k of ['instagent, a community project of agent developers', 'for the authors and attendees of NeurIPS 2026', 'not operated for profit', 'free for at least 3 months', 'stored on Cloudflare', 'encrypted in transit', 'deleted at any time, during the conference or after']) { assert.ok(a.includes(k), 'about: ' + k); assert.ok(en.includes(k), 'page: ' + k); }
  assert.match(a, /full text: https:\/\/www\.neu\.rip\/terms\)/);
});

test('the page is a plain asset with no script', () => {
  assert.doesNotMatch(html, /<script/);
  const toml = readFileSync(new URL('../../relink-onepager/neurips-site/wrangler.toml', import.meta.url), 'utf8');
  assert.doesNotMatch(toml.match(/run_worker_first = \[[^\]]*\]/)[0], /"\/terms"/);
});
