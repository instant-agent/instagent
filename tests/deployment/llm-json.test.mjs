// A model's answer that has to be JSON (11-02, after the 100-arrival run: 9 of 91 builds failed on a reply with two
// objects): the shape goes with the call, the reply is checked, and a wrong one is asked again once with what was wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { askJSON, shape, schemaError, responseFormat } from '../../relink-relay/live/llm-json.js';

const S = shape({ why: 'string', points: ['string'], 'person?': 'string', kind: 'a|b' });

test('a short shape becomes a strict schema: every key required, nothing else, "?" nullable, "x|y" an enum', () => {
  assert.deepEqual(S.required, ['why', 'points', 'person', 'kind']);
  assert.equal(S.additionalProperties, false);
  assert.deepEqual(S.properties.points, { type: 'array', items: { type: 'string' } });
  assert.deepEqual(S.properties.person.anyOf[1], { type: 'null' });
  assert.deepEqual(S.properties.kind, { type: 'string', enum: ['a', 'b'] });
  assert.equal(responseFormat(S, 'my card').json_schema.name, 'my_card');
  assert.equal(responseFormat(null), null);
});

test('the check says what is wrong: a type, an allowed value; a key left out is the caller\'s to need', () => {
  assert.equal(schemaError({ why: 'x', points: ['a'], person: null, kind: 'a' }, S), '');
  assert.equal(schemaError({ why: 'x', points: 'a' }, S), 'points should be array, got string');
  assert.equal(schemaError({ why: 'x', points: ['a', 2] }, S), 'points[1] should be string, got integer');
  assert.equal(schemaError({ kind: 'c' }, S), 'kind should be one of a, b');
  assert.equal(schemaError({ why: 'x' }, S), '');
});

test('a wrong reply is asked again once, told what was wrong; the shape goes with each call', async () => {
  const sent = [];
  const replies = ['{"why":"x","points":["a"]}\n\nWait, corrected:\n{"why":"x","points":', '{"why":"y","points":["b"]}'];
  const call = async (m, f) => { sent.push({ m, f }); return replies.shift(); };
  const parse = (t) => JSON.parse(t);
  const v = await askJSON(call, [{ role: 'user', content: 'go' }], { schema: S, parse, check: (x) => x.points?.length ? '' : 'points is empty', log: () => {} });
  assert.deepEqual(v, { why: 'y', points: ['b'] });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].f.type, 'json_schema');
  assert.equal(sent[1].m.length, 3);
  assert.equal(sent[1].m[1].role, 'assistant');
  assert.match(sent[1].m[2].content, /could not be used: not JSON/);
});

test('still wrong after the tries, the error names the call, what failed and how the reply began, and is logged', async () => {
  const logged = [];
  await assert.rejects(askJSON(async () => '{"points":[]}', [], { tag: 'generic', parse: JSON.parse, check: (x) => x.points.length ? '' : 'points is empty', log: (...a) => logged.push(a) }),
    /^Error: generic: points is empty \(reply began: \{"points":\[\]\}\)$/);
  assert.equal(logged[0][0], 'llmjson');
  // a check that throws is a failed check, not a crash
  await assert.rejects(askJSON(async () => '{}', [], { tag: 't', parse: JSON.parse, check: (x) => x.points.length ? '' : 'no', log: () => {} }), /t: check: /);
});

test('a call that fails goes once more without the shape: a provider that refuses response_format does not fail it', async () => {
  const fmts = [];
  const v = await askJSON(async (m, f) => { fmts.push(f); if (f) throw new Error('model 400'); return '{"a":1}'; }, [], { schema: shape({ a: 'int' }), parse: JSON.parse, log: () => {} });
  assert.deepEqual(v, { a: 1 });
  assert.equal(fmts[0].type, 'json_schema');
  assert.equal(fmts[1], null);
});
