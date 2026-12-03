import test from 'node:test';
import assert from 'node:assert/strict';
import { mountReview } from '../../andbot-join/site/join/review.mjs';

const draft = { id: '1234567890abcdef', token: 'a'.repeat(32) };
const hash = '#' + draft.id + '.' + draft.token;
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const data = { name: 'Alice', lang: 'zh', aims: [], tiles: [], prefs: {}, build: null };
const fetchImpl = async url => url.endsWith('/review') ? Response.json(data) : url.endsWith('/taste') ? Response.json({ aims: null }) : url.endsWith('/intro') ? Response.json({ intro: '' }) : Response.json({ error: 'not_found' }, { status: 404 });

// the on-screen keyboard must not move the page when an input is focused
test('the review page is a frame on the visible viewport: it follows the keyboard, the dock steps aside, a redraw puts the field back without scrolling', async () => {
  const listeners = {}, on = (name, fn) => { (listeners[name] ||= []).push(fn); };
  const props = {}, classes = new Set();
  const root = { style: { setProperty: (k, v) => { props[k] = v; } }, classList: { toggle: (c, v) => { if (v) classes.add(c); else classes.delete(c); return v; } } };
  const vvOn = {}, vv = { height: 500, offsetTop: 0, addEventListener: (name, fn) => { vvOn[name] = fn; } };
  const focused = [];
  const field = { tagName: 'INPUT', type: 'text', id: 'review-name', disabled: false, focus: options => focused.push(options) };
  const app = { innerHTML: '', setAttribute() {}, addEventListener: on, contains: el => el === field };
  const doc = { getElementById: id => id === 'app' ? app : id === 'review-name' ? field : null, activeElement: null, documentElement: root };
  let scrolled = 0;
  const win = { location: { hash, search: '', origin: 'https://lab.and.bot' }, fetch: fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, localStorage: {}, addEventListener() {},
    visualViewport: vv, scrollY: 0, scrollTo: () => { scrolled++; }, matchMedia: () => ({ matches: true }), requestAnimationFrame: fn => fn() };
  const controller = mountReview({ document: doc, window: win }); await flush();
  assert.equal(props['--vvh'], '500px');
  // the keyboard opens: the frame shrinks to what is left, and a document iOS slid up goes back
  vv.height = 260; vv.offsetTop = 40; win.scrollY = 120; vvOn.resize();
  assert.equal(props['--vvh'], '260px'); assert.equal(props['--vvt'], '40px'); assert.equal(scrolled, 1);
  doc.activeElement = field; listeners.focusin.forEach(fn => fn({ target: field }));
  assert.ok(classes.has('kb'), 'the dock steps aside while a field has the keyboard');
  // a redraw with the field in use puts the focus back without scrolling
  controller.setName('A'); await flush();
  assert.deepEqual(focused.at(-1), { preventScroll: true });
  doc.activeElement = null; listeners.focusout.forEach(fn => fn({})); await new Promise(done => setTimeout(done, 5));
  assert.ok(!classes.has('kb'));
  controller.destroy();
});
