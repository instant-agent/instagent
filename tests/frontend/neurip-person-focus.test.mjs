import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const modal = html.slice(html.indexOf('  var PERSON ='), html.indexOf('  /* the person sheet is where'));

test('the person dialog confines keyboard focus and Escape restores a redrawn entry by identity', () => {
  const document = {
    visibilityState: 'visible',
    addEventListener(type, handler, capture) {
      assert.equal(type, 'keydown');
      assert.equal(capture, true);
      this.keydown = handler;
    },
  };
  function control(dataset = {}) {
    return {
      dataset, tabIndex: 0, connected: true,
      getClientRects() { return this.connected ? [1] : []; },
      hasAttribute: () => false, matches: () => false,
      focus() { document.activeElement = this; },
    };
  }
  const initial = control({ personKey: 'peer' }), replacement = control({ personKey: 'peer' }), other = control({ personKey: 'other' });
  const tab = control(), header = {}, panel = {};
  const close = control(), pin = control(), composer = control(), send = control();
  const controls = [close, pin, composer, send];
  let entries = [initial], sheet;
  const todo = {
    hidden: false, children: [panel],
    get lastElementChild() { return sheet; },
    querySelectorAll: () => entries,
    insertAdjacentHTML() {
      sheet = {
        parentElement: this, querySelector: s => s === '[data-hclose2]' ? close : null,
        querySelectorAll: () => controls,
        remove: () => { todo.children = [panel]; sheet = null; },
      };
      this.children.push(sheet);
    },
  };
  const app = { children: [header, todo] };
  document.body = { children: [app] };
  todo.parentElement = app;
  app.parentElement = document.body;
  const context = vm.createContext({
    document, todo, TAB: 'todo', CDIRTY: false, LOCFOR: null, seg: { querySelector: () => tab },
    getComputedStyle: () => ({ visibility: 'visible' }),
    personSheet0: () => '',
    connPaint() { initial.connected = false; entries = [other, replacement]; },
  });
  vm.runInContext(modal, context);
  const key = (name, shiftKey = false) => {
    let prevented = false;
    document.keydown({ key: name, shiftKey, preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
    return prevented;
  };

  initial.focus();
  context.personShow({}, initial);
  assert.equal(document.activeElement, close);
  assert.equal(panel.inert, true);
  assert.equal(header.inert, true);
  assert.equal(key('Tab', true), true);
  assert.equal(document.activeElement, send);
  assert.equal(key('Tab'), true);
  assert.equal(document.activeElement, close);
  composer.focus();
  assert.equal(key('Tab'), false, 'the composer keeps the native Tab order');
  context.CDIRTY = true;
  assert.equal(key('Escape'), true);
  assert.equal(sheet, null);
  assert.equal(header.inert, false);
  assert.equal(panel.inert, false);
  assert.equal(document.activeElement, replacement);
});
