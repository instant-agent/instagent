import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReading } from '../quality.js';

const pages = [{ path: '/', text: 'Acme builds evaluation tools for agents. Our team ships every week.' }];
const page = (o) => ({ pages: [{ n: 1, what: 'Acme 的官网', relation: 'self', evidence: '', ...o }] });

test('a page that never names them is not theirs', () => {
  const u = checkReading(page({ role: '创始人' }), pages, { marks: ['Sam Lin'] });
  assert.equal(u.pages[0].relation, 'unclear');
  assert.equal(u.pages[0].unverified, true);
  assert.equal(u.pages[0].role, '看不出');
});

test('what they said about the page stands in for their name on it', () => {
  const u = checkReading(page({ role: '据 TA 说：联合创始人，负责评测' }), pages, { marks: ['Sam Lin'], stated: true });
  assert.equal(u.pages[0].relation, 'self');
  assert.equal(u.pages[0].role, '据 TA 说：联合创始人，负责评测');
});

test('a role the model made up is still dropped when they said something', () => {
  const u = checkReading(page({ role: '创始人' }), pages, { marks: ['Sam Lin'], stated: true });
  assert.equal(u.pages[0].relation, 'self');
  assert.equal(u.pages[0].role, '看不出');
});

test('same-account Pages association accepts a different byline but never invents a role', () => {
  const u = checkReading(page({ role: '创始人' }), pages, { marks: ['qishaoxuan'], linked: true });
  assert.equal(u.pages[0].relation, 'self');
  assert.equal(u.pages[0].role, '看不出');
});
