import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const fn = page.match(/  var NOAV = \{\};[\s\S]*?\n  function aboutTo[\s\S]*?\n  \}/)[0];
const sp = page.match(/    var sp = s\.match\(([^\n]*?)\);\n/)[1];
const env = () => new Function('esc', 'L', 'API', 'window', 'PICB', `${fn}; return { speaker, NOAV };`)(
  (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), (z, e) => e, '/api', {}, '');

// a reply about or from one person opens with their avatar and name; a tap sends the next message to them (11-24)
test('the "@handle" first line of a reply is read as its speaker', () => {
  const m = (t) => new Function('s', `return s.match(${sp});`)(t);
  assert.deepEqual([...m('@neurips-agenda\nTomorrow…')].slice(1, 4), ['neurips-agenda', undefined, 'Tomorrow…']);
  assert.equal(m('@alfonso · Alfonso Amayuelas\nHe…')[2], 'Alfonso Amayuelas');
  assert.equal(m('@saharabdelnabi')[1], 'saharabdelnabi');
  assert.equal(m('Email me @ noon\nok'), null);
  assert.equal(m('Ask @alfonso about it'), null);
});

test('with a handle the chip is a tap-to-message button; without one it only shows who', () => {
  const { speaker } = env();
  const a = speaker('alfonso', 'Alfonso Amayuelas');
  assert.match(a, /^<button type="button" class="spk" data-to="p:alfonso"/);
  assert.match(a, /src="\/api\/avatar\/alfonso\.jpg"/);
  assert.match(a, />Alfonso Amayuelas <small>@alfonso<\/small>/);
  const b = speaker('', 'Sahar Abdelnabi');
  assert.match(b, /^<span class="spk off">/);
  assert.doesNotMatch(b, /data-to|<img/);
});

test('the relay\'s reply.about is read from the stream and applied to the answer\'s first bubble', () => {
  assert.match(page, /else if \(m\.type === 'reply'\) \{ reply = m\.reply \|\| ''; if \(m\.about && typeof m\.about === 'object'\) about = m\.about;/);
  assert.match(page, /if \(about && first && first\.nodeType === 1\) aboutTo\(first, about\);/);
});
