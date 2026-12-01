import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');

// /chat refuses an over-long message with 413 (members 20,000 characters, everyone else 500; 11-24): the page puts it back
// in the box unsent, with its length against the limit in red and send off until it fits
test('a 413 puts the message back in the box and drops its bubble', () => {
  const b = page.match(/      if \(r\.status === 413 && !intro\) \{[^\n]*\n/);
  assert.ok(b, '413 branch in ask()');
  assert.match(b[0], /wait\.remove\(\)/);
  assert.match(b[0], /outN\.remove\(\)/);
  assert.match(b[0], /kept\.pop\(\)/);
  assert.match(b[0], /MAXQ = jl\.max \|\| \(jl\.error === 'too_long' \? 500 :/);
  assert.match(b[0], /q\.value = raw/);
  assert.match(page, /<span class="qcnt" id="qcnt" hidden><\/span>\n\s*<button type="submit" id="send"/);
  assert.match(page, /if \(!quiet && !intro && MAXQ && text\.length > MAXQ\) \{ fit\(\); return; \}/);
});

test('over the known limit the count shows and send is off; under it both clear', () => {
  const src = page.match(/  function overQ\(\)[^\n]*\n  function fit\(\)[^\n]*\n/)[0];
  const q = { value: '', style: {}, scrollHeight: 20 }, send = { disabled: false }, qcnt = { hidden: true, textContent: '' };
  const run = (maxq, v, busy = false) => { q.value = v; new Function('q', 'send', 'qcnt', 'MAXQ', 'busy', 'matchMedia', `${src}; fit();`)(q, send, qcnt, maxq, busy, () => ({ matches: false })); };
  run(0, 'x'.repeat(900));
  assert.equal(qcnt.hidden, true); assert.equal(send.disabled, false);
  run(500, 'x'.repeat(900));
  assert.equal(qcnt.hidden, false); assert.equal(send.disabled, true); assert.equal(qcnt.textContent, '900 / 500');
  run(500, 'x'.repeat(500));
  assert.equal(qcnt.hidden, true); assert.equal(send.disabled, false);
  run(20000, 'x'.repeat(20001));
  assert.equal(qcnt.textContent, '20,001 / 20,000');
});
