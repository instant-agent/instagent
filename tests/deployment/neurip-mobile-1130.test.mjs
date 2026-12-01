// neu.rip, the iPhone walk 11-30 (neurips-mobile-test-1130.md): O18 a refresh kept nothing for a visitor without an
// invitation; B10 the BYO Agents row was echoed "BYO AgentsDesktop"; O16 the Schedule and Papers pages' hints were cut on a
// phone; O17 the home card said Schedule and the octopus menu Agenda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const fn = (name) => { const i = page.indexOf('function ' + name + '('); assert.ok(i > 0, name); return page.slice(i, page.indexOf('\n  }', i) + 4); };
const L = (lang) => (zh, en) => (lang === 'zh' ? zh : en);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

test('O18: an invited page and a visitor keep their turns under different keys, read before anything is drawn', () => {
  const line = page.match(/\n  var KEEP = [^\n]*/)[0];
  const keyOf = (inv) => new Function('document', line + '; return KEEP;')({ documentElement: { hasAttribute: (a) => a === 'data-inv' && inv } });
  assert.equal(keyOf(true), 'nr-chat');
  assert.equal(keyOf(false), 'nr-chat-v');
  // data-inv is the Worker's mark of an invited page (worker.js asInv)
  assert.match(readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8'), /asInv \? '<html data-inv="1"'/);
});

// welcome() and replay() with the page around them stubbed: what is drawn, in order
function draw(ME, kept) {
  const drawn = [], feed = { innerHTML: 'old', scrollTop: 9 };
  const src = fn('welcome') + fn('replay') + '; welcome(); return { feed, restoring };';
  const out = new Function('ME', 'kept', 'feed', 'seg', 'add', 'bot', 'esc', 'welcomeCard', 'gateHere', 'down', 'shownFix', 'visitorWelcome', 'paintTodo', 'tab', 'TAB', 'setTimeout', 'confirmed', 'stepOne', 'handoff', 'meKey', 'localStorage', 'var restoring = false, OK = "", fullSheet = null;' + src)(
    ME, kept, feed, { hidden: false }, (h, c) => { drawn.push([c, h]); return {}; }, (t) => { drawn.push(['bot', t]); return {}; }, esc,
    () => 'WELCOME', (bad) => { drawn.push(['gate', !!bad]); }, () => drawn.push(['down']), () => {}, () => drawn.push(['visitor']), () => {}, () => {}, 'chat', () => {}, () => false, () => 'STEP',
    () => {}, () => 'g', { setItem() {} });
  return { drawn, feed: out.feed, restoring: out.restoring };
}

test('O18: a visitor without an invitation gets their kept turns back under the welcome after a refresh', () => {
  const kept = [{ k: 'out', t: 'RLHF workshops on Dec 11' }, { k: 'in', t: '[[gate]]' }];
  const r = draw({ gate: true }, kept);
  assert.deepEqual(r.drawn, [['msg in quick', 'WELCOME'], ['msg out', 'RLHF workshops on Dec 11'], ['bot', '[[gate]]'], ['down']]);
  assert.equal(r.restoring, false);
  // nothing kept: the welcome alone, at the top
  const none = draw({ gate: true }, []);
  assert.deepEqual(none.drawn, [['msg in quick', 'WELCOME']]);
  assert.equal(none.feed.scrollTop, 0);
  // a wrong link still says so, after the turns
  assert.deepEqual(draw({ gate: true, bad: true }, kept).drawn.at(-1), ['gate', true]);
});

test('O18: an invited guest gets their turns back as before', () => {
  const r = draw({ invited: true, guest: { name: 'Ada' }, gate: true }, [{ k: 'out', t: 'hi' }, { k: 'in', t: 'Hello Ada' }]);
  assert.deepEqual(r.drawn.slice(-3), [['msg out', 'hi'], ['bot', 'Hello Ada'], ['down']]);
});

test('O18: the invitation asked for in a turn is kept as a turn, so the refresh draws it again', () => {
  assert.match(page, /keep\('in', t, replyId\);\n[^\n]*\n    if \(s === '\[\[gate\]\]'\) return gateHere\(\);/);
  assert.match(page, /wait\.remove\(\); bot\('\[\[gate\]\]'\); return; \}/);
  // a row's echo is kept too, so its answer does not come back without it
  assert.match(page, /add\(esc\(label\), 'msg out'\); keep\('out', label\);/);
  // BYO Agents' answer (the line to copy, the connector button) is one kept turn, drawn whole again
  assert.match(page, /if \(k === 'agent'\) \{ bot\('\[\[agent\]\]'\); return; \}/);
  assert.match(page, /if \(s === '\[\[agent\]\]'\) return agentHow\(\);/);
  assert.doesNotMatch(fn('agentHow'), /bot\(/);
});

test('B10: a row with a tag is echoed with its title alone', () => {
  const row = new Function('esc', 'L', fn('row') + '; return row;')(esc, L('en'));
  const h = row({ k: 'agent', t: 'BYO Agents', tag: 'Desktop', these: ['claude'] });
  // the title is the <b>'s first child, the tag its own element after it
  assert.match(h, /<b>BYO Agents<i class="otag">Desktop<\/i><\/b>/);
  assert.match(page, /if \(b\.dataset\.go\) return choose\(b\.dataset\.go, b\.querySelector\('b'\)\.firstChild\.textContent\);/);
});

// the hint of the Schedule, Papers and Posters pages' box, at a width
function hint(kind, lang, narrow) {
  let html = '';
  const document = { createElement: () => ({ setAttribute() {}, set innerHTML(v) { html = v; }, get innerHTML() { return html; } }), querySelector: () => null };
  new Function('L', 'esc', 'document', 'matchMedia', 'toFull', 'opened', fn('asPage') + '; asPage({ appendChild() {}, classList: { add() {} } }, kind);'.replace('kind', JSON.stringify(kind)))(
    L(lang), esc, document, () => ({ matches: narrow }), () => {}, () => {});
  return html.match(/placeholder="([^"]*)"/)[1].replace(/&quot;/g, '"');
}
// columns as a phone draws them: a CJK character is two
const cols = (s) => [...s].reduce((n, c) => n + (/[　-鿿＀-￯]/.test(c) ? 2 : 1), 0);

test('O16: on a phone the pages\' hints are short enough for the one-line box; wide screens keep the long ones', () => {
  for (const kind of ['agenda', 'papers', 'poster']) {
    for (const lang of ['en', 'zh']) {
      const s = hint(kind, lang, true);
      // 390 px: about 250 px of box at 17 px type, some 30 columns
      assert.ok(cols(s) <= 30, `${kind} ${lang}: ${s} (${cols(s)})`);
      assert.ok(cols(hint(kind, lang, false)) > cols(s));
    }
  }
  assert.equal(hint('agenda', 'en', true), 'e.g. "agent workshops today"');
});

test('O17: the octopus menu and the home card both say Agenda (11-30, the user: "schedule 应该是 agenda")', () => {
  const kitHtml = new Function('ME', 'L', 'esc', 'SVG', fn('kitHtml') + '; return kitHtml;');
  for (const [lang, name, not] of [['en', 'Agenda', 'Schedule'], ['zh', '日程', '大会日程']]) {
    const h = kitHtml({}, L(lang), esc, () => '')();
    assert.ok(h.includes('>' + name + '<'), h);
    assert.ok(!h.includes(not), h);
  }
  assert.doesNotMatch(page, /L\('大会日程', 'Agenda'\)/);
  assert.match(page, /\{ k: 'program', t: L\('日程', 'Agenda'\)/);
});
