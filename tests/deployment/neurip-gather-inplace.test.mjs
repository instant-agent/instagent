// Gathering answers in place (11-29, dreaming's walk as simkai): Go redraws the open sheet even when the relay's answer carries no
// gathering; an invitation in Message gets its own Go / Not, and other people's knock cards go in a bubble of their own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Gathering, gatherInvitation, gatherView } from '../../relink-relay/live/network/gathering.js';
import { digestText } from '../../relink-relay/live/digest.js';
const page = readFileSync(new URL("../../relink-onepager/neurips-site/site/index.html", import.meta.url), "utf8");

test("Go / Not: buttons wait, the log is read again when the answer has no gathering, the open sheet is drawn again", () => {
  assert.match(page, /if \(o && o\.g\) \{ gApply\(o\.g\); done\(\); return o; \}/);
  assert.match(page, /if \(o && !o\.error\) return Promise\.resolve\(connLoad\(\)\)\.then\(function\(\)\{ done\(\); return o; \}\);/);
  assert.match(page, /function gBusy\(gid, on\)/);
});

test("an invitation in Message: its own Go / Not; other people's cards apart", () => {
  assert.match(page, /data-ginvact="go" data-gid=/);
  assert.match(page, /var giv = e\.target\.closest\('\[data-ginvact\]'\); if \(giv\) \{ if \(giv\.disabled\) return;/);
  // Go shows its answer at once, the relay's reply after (11-29, the user: "这个go 点击非常卡顿")
  assert.match(page, /if \(giv\.dataset\.ginvact === 'go' && gb0\) gb0\.outerHTML = '<div class="gstate ginvb">' \+ gPill\(L\('去', 'Going'\), true\)/);
  assert.match(page, /Promise\.resolve\(gAct\(gid0, giv\.dataset\.ginvact\)\)\.then\(function\(o\)\{ if \(!o \|\| o\.error\)/);
  // Feishu / DingTalk open on the first click on a computer (11-29, the user: "桌面版点击feishu也根本不跳转")
  assert.match(page, /if \(!phone\) \{ try \{ d\.scrollIntoView/);
  assert.match(page, /if \(pn\.querySelector\('\.ginvb'\)\) add\(ccardHtml\(m\.people\), 'msg in ccmsg'\)/);
  assert.match(page, /!\(hn\.querySelector && hn\.querySelector\('\.ginvb'\)\)/);
  assert.match(page, /connApply\(d\); if \(typeof gInvScan === 'function'\) gInvScan\(\);/, "restored invitations get their buttons once the log is read");
});

test("an invitation or expanded gathering face opens its person with a focus return target", () => {
  const start = page.indexOf('    var fhd = e.target.closest');
  const click = new Function('e', 'personOpen', page.slice(start, page.indexOf('    var lsh =', start)));
  const button = {};
  const calls = [];
  for (const enabled of [true, false]) {
    const face = {
      title: 'Fixture Guest',
      dataset: { fh: 'fixture-guest' },
      closest(selector) {
        if (selector === 'button,[tabindex]') return button;
        assert.equal(selector, '.ginvc,.gfaces[aria-expanded=true]');
        return enabled ? {} : null;
      },
    };
    click({ target: { closest: () => face } }, (...args) => calls.push(args));
  }
  assert.deepEqual(calls, [['fixture-guest', 'Fixture Guest', button]]);
});

test("an ended invitation stays ended on every log read", () => {
  assert.match(page, /if \(it\.ended\) return '<div class="gstate ginvb">' \+ gPill\(L\('已结束', 'Ended'\)\) \+ '<\/div>';/);
});

test("an invitation whose gathering left the log (a reset) shows Ended; the relay's own sentence is what is recognised", () => {
  const m = page.match(/var gInvLike = (function\(t\)\{[\s\S]*?\});\n/); assert.ok(m);
  const like = eval("(" + m[1] + ")");
  assert.ok(like('Shihao Weng invites you: "Heading to the Queer in AI Workshop" (Wed 12/9 09:00 · C2.2 & C2.3). Going?'));
  assert.ok(like('Shihao Weng invites you: "Dinner" (Wed 12/9 19:00), 2/6 in. Going?'));
  assert.ok(like('Shihao Weng 邀请你：「一起吃饭」（周三 19:00）。去不去？'));
  assert.ok(!like('Shihao Weng invites you to coffee. Going?'));
});

function invitationUI(items) {
  const code = page.slice(page.indexOf('  var gEnded ='), page.indexOf('  // the relay\'s own invitation sentence'));
  const CLOG = { items: Object.fromEntries(items.map(g => ['g:' + g.id, { kind: 'gather', g }])) };
  return new Function('CLOG', 'gLine', 'L', 'esc', code + '; return { gInvFor, gInvHtml };')(
    CLOG, g => g.line || g.title || '', (zh, en) => en, s => String(s));
}
const lunch = { id: '1111111111', owner: 'fixture-host', owner_name: 'Host', title: 'Same gathering', when: '12:00', where: 'Cafe', status: 'open', mine: 'invited' };
const dinner = { ...lunch, id: '2222222222', when: '19:00' };
const record = g => ({ ...g, members: [{ pk: g.owner, name: g.owner_name }], invited: [{ pk: 'fixture-guest', name: 'Guest', st: 'wait' }], skipped: [], asks: [], waitlist: [] });

test('a digest keeps a separate ID on each invitation line when rendered and restored', () => {
  const md = page.slice(page.indexOf('  function md('), page.indexOf('  // a picture from the network'));
  const parse = page.slice(page.indexOf('  function gInvParse('), page.indexOf('  /* each state of an invitation'));
  const render = new Function('esc', md + parse + '; return md;')(String);
  const text = digestText([lunch, dinner].map(g => ({ kind: 'gather', text: gatherInvitation(record(g), false) })), false);
  const html = render(text);
  assert.deepEqual([...html.matchAll(/data-ginvid="([a-f0-9]{10})"/g)].map(m => m[1]), [lunch.id, dinner.id]);
  assert.equal((html.match(/data-ginvline/g) || []).length, 2);
  assert.equal(render(text), html, 'restoring the same raw message preserves the IDs');
  assert.doesNotMatch(html, /\[\[gather:/);
});

test('same host, same title: ID binds lunch even when dinner is first, renamed or already answered', () => {
  const ui = invitationUI([dinner, lunch]);
  for (const zh of [true, false]) {
    const text = gatherInvitation(record(lunch), zh);
    assert.equal(ui.gInvFor(text).g.id, lunch.id);
    assert.match(ui.gInvHtml(ui.gInvFor(text)), /data-gid="1111111111"/);
    assert.equal(ui.gInvFor('restored card', lunch.id).g.id, lunch.id);
  }
  const changed = invitationUI([dinner, { ...lunch, title: 'Changed', when: '13:00', mine: 'member' }]);
  assert.equal(changed.gInvFor(gatherInvitation(record(lunch), false)).g.mine, 'member');
});

test('missing or ended IDs never fall back to a newer same-name invitation', () => {
  const text = gatherInvitation(record(lunch), false);
  for (const items of [[dinner], [dinner, { ...lunch, status: 'cancelled' }], [dinner, { ...lunch, status: 'done' }]]) {
    const ui = invitationUI(items), it = ui.gInvFor(text);
    assert.deepEqual(it, { ended: true });
    assert.doesNotMatch(ui.gInvHtml(it), /data-gid/);
  }
});

test('legacy invitations require unique owner, exact title and stated time; ambiguity has no Go', () => {
  const ui = invitationUI([dinner, lunch, { ...lunch, id: '3333333333', owner_name: 'Other host' }]);
  for (const zh of [true, false]) {
    const text = gatherInvitation(record(lunch), zh).replace(/ \[\[gather:.*\]\]$/, '');
    assert.equal(ui.gInvFor(text).g.id, lunch.id);
  }
  const ambiguous = ui.gInvFor('Host invites you: "Same gathering". Going?');
  assert.deepEqual(ambiguous, { ambiguous: true });
  assert.doesNotMatch(ui.gInvHtml(ambiguous), /data-gid/);
  assert.equal(ui.gInvFor('Host invites you: "Same". Going?'), null);
});

test('clicking the ID chosen from the invitation saves only that gathering membership', async () => {
  const make = async g => {
    const saved = new Map();
    const storage = { get: async k => structuredClone(saved.get(k)), put: async (k, v) => saved.set(k, structuredClone(v)), async transaction(fn) { return fn(this); } };
    const gathering = new Gathering(storage);
    await gathering.create({ ...record(g), owner: { pk: g.owner, name: g.owner_name }, invite: record(g).invited });
    return { gathering, saved };
  };
  const a = await make(lunch), b = await make(dinner);
  const ui = invitationUI([gatherView(await b.gathering.get(), 'fixture-guest'), gatherView(await a.gathering.get(), 'fixture-guest')]);
  const id = ui.gInvFor(gatherInvitation(record(lunch), false)).g.id;
  await (id === lunch.id ? a : b).gathering.answer('fixture-guest', 'go');
  assert.ok((await a.gathering.get()).members.some(m => m.pk === 'fixture-guest'));
  assert.ok(!(await b.gathering.get()).members.some(m => m.pk === 'fixture-guest'));
});

test("each invitation state is a pill with one small action; an ended one is drawn from its own words (11-29)", () => {
  const f = page.slice(page.indexOf('function gInvParse('), page.indexOf('\n  }', page.indexOf('function gInvParse(')) + 4);
  const p = new Function(f + ';return gInvParse')();
  assert.deepEqual(p('Dico Angelo invites you: "Heading to "To score or not to score" soon?" (Wed 12/9 14:00 · TikTok Entertainment Center), 4/6 in. Going?'), { owner_name: 'Dico Angelo', line: 'Heading to "To score or not to score" soon?', when: 'Wed 12/9 14:00 · TikTok Entertainment Center' });
  assert.deepEqual(p('Shihao Weng 邀请你：「一起吃饭」（周三 19:00）。去不去？'), { owner_name: 'Shihao Weng', line: '一起吃饭', when: '周三 19:00' });
  for (const t of ["L('已结束', 'Ended')", "L('去', 'Going'), true", "L('等 TA 同意', 'Waiting for them')"]) assert.ok(page.includes(t), t);
});

test("no declined state: one Go, hold for Ignore, and a said-no invitation leaves the page (11-29)", () => {
  assert.ok(!page.includes("gPill(L('不去', 'Not going'))") && !page.includes("L('改为去', 'Go after all')"));
  assert.match(page, /data-ginvact="not" data-gid="' \+ esc\(g\.id\) \+ '" hidden>' \+ esc\(L\('忽略', 'Ignore'\)\)/);
  assert.match(page, /if \(!m\) return '<div class="ginvb" hidden><\/div>';/);
  assert.match(page, /function gInvHide\(n, it\)\{ if \(!n \|\| !it \|\| it\.ended \|\| !it\.g \|\| it\.g\.mine\) return; n\.hidden = true;/);
  assert.match(page, /tm = setTimeout\(function\(\)\{ show\(n\); \}, 500\)/);
  assert.match(page, /document\.addEventListener\('contextmenu'/);
});
