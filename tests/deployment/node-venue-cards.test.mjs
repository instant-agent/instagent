// 11-23 conversation test (first 30 of the set, 54%), the three parts that are the relay's:
// 1. on-site facts only from the event's own material: Sydney's and Atlanta's WiFi, coffee, lunch and address were all
//    answered with AIE Shanghai's Hilton WiFi and StepFun Lounge
// (the second, a request to Yi Peng for "the organizer", is the context judge's: the user, "可以出现我啊", so nobody is hidden)
// 2. a person card the model could not write ("I can't fulfill this request fully…") is the plain card
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nodeConf } from '../../relink-relay/live/node-config.js';
import { live } from './support/live-modules.mjs';
import { shape } from '../../relink-relay/live/llm-json.js';
const { POINTS_SHAPE } = await live('context/person-cards.js');

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('on-site facts are a part of the event: AIE Shanghai has them, NeurIPS does not', () => {
  assert.equal(nodeConf('aie-shanghai-2026').venue, true);
  // NeurIPS: its own facts per venue (venue-neurips.js, collected 11-23), keys led by the city or "All venues"
  const nv = nodeConf('neurips-2026').venue;
  assert.equal(Object.keys(nv).length, 54);
  for (const c of ['All venues', 'Sydney', 'Atlanta', 'Paris']) assert.ok(nv[`${c} visa and invitation letter`]);   // c021
  for (const k of Object.keys(nv)) assert.match(k, /^(Sydney|Atlanta|Paris|All venues) /);
  for (const c of ['Sydney', 'Atlanta', 'Paris']) assert.ok(nv[`${c} not published yet`]);
  assert.doesNotMatch(JSON.stringify(nv), /StepFun|Hilton Honors/);   // not AIE Shanghai's
  assert.equal(nodeConf('some-new-event').venue, false);
  const own = nodeConf('some-new-event', { venue: { 'Lyon WiFi': 'Guest' } }).venue;   // a KV record gives an event its own
  assert.deepEqual(own, { 'Lyon WiFi': 'Guest' });
  assert.equal(nodeConf('neurips-2026', { venue: { 'Sydney WiFi': 'NeurIPS2026' } }).venue['Sydney WiFi'], 'NeurIPS2026');   // or fills in one
  assert.equal(Object.keys(nodeConf('neurips-2026', { venue: { 'Sydney WiFi': 'NeurIPS2026' } }).venue).length, 54);
  // the welcome tool: no facts of its own, it says so (the web page's own welcome marker stays)
  const w = src.slice(src.indexOf('      case "welcome": {'), src.indexOf('      case "transcript": {'));
  assert.match(w, /if \(vc\.venue !== true && \(k !== "menu" \|\| C\.S\?\.ch !== "web"\)\) return \{ info: `No on-site facts for/);
  assert.match(w, /const pick = f\.filter\(\(\[n\]\) => n\.startsWith\("All venues"\) \|\| city && n\.startsWith\(city \+ " "\)\);/);
  assert.match(w, /what is listed as not published yet is said to be not published yet/);
  assert.match(w, /call welcome again with city/);
  assert.match(w, /without another event's/);
  // the fixed WiFi / help answers before any model are AIE's only
  const t = src.slice(src.indexOf('  async welcomeTurn(contact, text, onPart) {'), src.indexOf('    const ch = await this.obChannel(contact, onPart) || "web";', src.indexOf('  async welcomeTurn(')));
  assert.match(t, /const conf = nodeConf\(node, .*\), W = welcomeOf\(conf\);\n    if \(conf\.venue !== true \|\| k === "menu" && !W\) return null;/);
});

test('a person card the model could not write falls back to the plain card', () => {
  // the card code lives in the entry and in context/person-cards.js and instant/answer-cards.js since 11-29
  const cardSrc = [src, ...['context/person-cards.js', 'instant/answer-cards.js'].map((f) => readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'))].join('\n');
  assert.deepEqual(POINTS_SHAPE, shape({ why: "string", points: ["string"], person: "string", written: "boolean" }));
  assert.match(cardSrc, /- written: false only when the material does not let you write this card/);
  assert.match(cardSrc, /if \(j\.written === false\) throw new Error\("not written"\);/);
  // the other card path: no card is a failed card, which is the plain one
  // a character file cut off at its title is no file (pchar:hanangani, 11-23)
  assert.match(cardSrc, /var PCHAR_MIN = 200;/);
  assert.match(cardSrc, /if \(String\(t \|\| ""\)\.trim\(\)\.length < PCHAR_MIN\) throw new Error\(`character cut off/);
  assert.match(cardSrc, /if \(String\(ch\?\.text \|\| ""\)\.trim\(\)\.length >= PCHAR_MIN\) \{/);
  assert.match(cardSrc, /When the material does not let you write this card, return \{"cards": \[\]\}/);
  assert.match(cardSrc, /\.then\(\(c\) => c \|\| plainCard\(m, i\), \(\) => plainCard\(m, i\)\)/);
});
