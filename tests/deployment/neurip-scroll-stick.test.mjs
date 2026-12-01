import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');

// 11-25: a long conversation jittered and would not scroll up: every picture's onload pulled the feed to the bottom
test('the feed follows new things only while it sits at the bottom', () => {
  const src = html.match(/  var FEEDB = true;\n[^\n]+\n[^\n]+/)[0];
  const listeners = {};
  const feed = { scrollTop: 0, scrollHeight: 2000, clientHeight: 600, addEventListener: (t, f) => { listeners[t] = f; } };
  const down = new Function('feed', src + '\nreturn down;')(feed);
  down(); assert.equal(feed.scrollTop, 2000, 'at the bottom at first');
  // the reader scrolls up, then a picture loads (onload passes an Event)
  feed.scrollTop = 300; listeners.scroll();
  feed.scrollHeight = 2400; down({ type: 'load' });
  assert.equal(feed.scrollTop, 300, 'a load does not move someone reading above');
  // their own send still goes down
  down(true); assert.equal(feed.scrollTop, 2400);
  // back near the bottom, it follows again
  feed.scrollTop = 2400 - 600 - 40; listeners.scroll(); feed.scrollHeight = 2800; down();
  assert.equal(feed.scrollTop, 2800);
});

test('own acts force the bottom; pictures and streamed parts do not', () => {
  assert.match(html, /outN = add\(esc\(text\), 'msg out'\); down\(true\);/);
  assert.match(html, /if \(t === 'chat'\) \{ down\(true\);/);
  assert.match(html, /restoring = false; down\(true\);/);
  assert.ok((html.match(/onload = down;/g) || []).length >= 2);
});
