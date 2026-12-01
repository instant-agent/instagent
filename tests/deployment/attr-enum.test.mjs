// 11-24, the staging field count: 13 of 5,202 attrs had a stage outside the list ("PhD student", "industtry", a name);
// find compares stage to "student", so such a record turned a student into "not a student"
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attrCheck } from '../../relink-relay/live/network/discovery.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');

test('only the listed stages and cities pass; anything else goes back with what was wrong', () => {
  assert.equal(attrCheck({ people: [{ handle: 'a', stage: 'student', stage_ev: 'PhD student', city: 'Sydney', city_ev: 'poster in Sydney' }, { handle: 'b', stage: '', city: '' }] }), '');
  assert.match(attrCheck({ people: [{ handle: 'a', stage: 'PhD student', city: 'Sydney' }] }), /@a: stage "PhD student" is not one of/);
  assert.match(attrCheck({ people: [{ handle: 'a', stage: 'faculty', city: 'Los Angeles' }] }), /@a: city "Los Angeles"/);
  assert.match(disc, /schema: ATTR_SHAPE\(\), check: attrCheck \}/);
});

test('a stage, city or location without its phrase goes back; a title alone is not a stage', () => {
  assert.match(attrCheck({ people: [{ handle: 'a', stage: 'industry', stage_ev: '', city: '' }] }), /@a: stage "industry" has no stage_ev phrase/);
  assert.equal(attrCheck({ people: [{ handle: 'a', stage: 'industry', stage_ev: 'ML engineer at Meta', city: '' }] }), '');
  assert.match(disc, /A job title alone does not say it/);
});

test('industry and faculty name the employer; the directory city stays when the model leaves it out', () => {
  assert.match(disc, /"industry" \(employed by a company, and the phrase names it/);
  assert.match(disc, /if \(dc && !v\.city\) Object\.assign\(v, \{ city: dc, city_ev: `conference city \(directory\): \$\{e\.city\}` \}\)/);
});
