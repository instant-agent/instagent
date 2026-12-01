import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PACE, paceGate, paceRoom, paceArmed, paceItem, paceText, paceState } from '../../relink-relay/live/pace.js';

// 11-06, the user: "先推一组 8 个（或者少于 8 个）。如果对方后续有互动，你再接着推；要是没互动，就别硬推了。对方互动之后，原则上隔
// 10 分钟，你可以先发一个文字版，问问还有哪些人…他想看再出图片"
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const match = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
const room = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { m, get: async (k) => m.get(k), put: async (o) => { for (const [k, v] of Object.entries(o)) m.set(k, v); } }; };

test('one first batch of up to 8, then everything waits', async () => {
  const S = store(), t0 = 1e12, out = [];
  for (let i = 0; i < 10; i++) out.push(await paceGate(S, 'max', t0 + i * 1000));
  assert.deepEqual(out, [...Array(8).fill('send'), 'wait', 'wait']);
  // a smaller batch: once its window is over, nothing more is pushed
  const S2 = store();
  assert.equal(await paceGate(S2, 'ann', t0), 'send');
  assert.equal(await paceGate(S2, 'ann', t0 + PACE.WINDOW + 1), 'wait');
  // shown a card before this: their batch is behind them (since 11-09 the one quiet card, below, then nothing)
  const S3 = store({ 'total:bo': 5 });
  assert.equal(await paceRoom(S3, 'bo', t0), 1);
  assert.equal(await paceGate(S3, 'bo', t0), 'send');
  assert.equal(await paceGate(S3, 'bo', t0 + 1000), 'wait');
});

test('their message arms the list ten minutes out, once until it goes', () => {
  const a = paceArmed(null, { h: 'max', contact: 'web-l1', node: 'n' }, 1000);
  assert.equal(a.due, 1000 + 10 * 6e4);
  assert.equal(paceArmed(a, { h: 'max', contact: 'web-l1', node: 'n' }, 5000), null);
});

test('the list is text: who, where from, a line each, and how to see their cards', () => {
  const p = { id: 'p1', members: ['max', 'leon', 'ann'], names: { leon: 'Leon Liang', ann: '安' }, affs: { leon: '美 ONE AI' }, texts: { max: '你们都在做 agent 应用。\n更多…' } };
  const it = paceItem(p, 'max');
  assert.deepEqual(it.who, ['Leon Liang（美 ONE AI）', '安']);
  const zh = paceText([it], true, 2);
  assert.match(zh, /^还有几位可能聊得来：\n1\. Leon Liang（美 ONE AI）、安\n {3}你们都在做 agent 应用。\n还有 2 位没列出来。\n\n想看谁的卡片，回序号或名字就行；都想看就回「都看」。$/);
  assert.match(paceText([it], false), /1\. Leon Liang \(美 ONE AI\), 安/);
  const line = paceState({ at: 1000, items: [{ n: 1, id: 'p1', who: ['Leon Liang', '安'] }] }, 1000 + 12 * 6e4);
  assert.match(line, /\(12 min ago\): 1\. Leon Liang, 安 \[id p1\]\. Asking to see one or some of them[\s\S]*show_more \{ids: \[their ids\]\}/);
  assert.equal(paceState({ at: 1000, items: [{ n: 1, id: 'p1', who: [] }] }, 1000 + PACE.LISTED_MS + 1), '');
});

test('wired: the job, the room and yes cards go through the pace; 看更多 takes picks; the thread arms and sends the list', () => {
  const wrote = 'async () => (await aliveOf(deps, [h], now)).get(h) || 0';
  assert.ok(match.includes(`if (cap.show == null && !opts.dry && await paceGate(S, h, now, ${wrote}) === "wait") return "wait";`));
  assert.ok(room.includes(`if (cap.show == null && !opts.dry) return paceGate(S, h, now, ${wrote});`));
  assert.match(match, /const room = Math\.min\(8, await paceRoom\(S, h, Date\.now\(\), async \(\) => \(await aliveOf\(deps, \[h\]\)\)\.get\(h\) \|\| 0\)\);\n\s+if \(!room\) continue;/);
  assert.match(match, /export async function releaseMore\(env, deps, node, h, contact, zh, prefs = \{\}, only = null, o = \{\}\)/);
  assert.match(match, /if \(env\.MATCH_SHOW\) rep\.moreHint = /);
  assert.match(src, /if \(me && S\.node\) await this\.paceArm\(contact, me, S\.node\)/);
  assert.match(src, /if \(me\.handle && this\.paceArm\) await this\.paceArm\(/);
  assert.match(src, /await this\.paceTick\(\)\.catch/);
  assert.match(src, /releaseMore\(env, deps, node, h, contact, zh, [^\n]*, ids\);/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"pace\.js"/);
});

// 11-09, the night after the event: proposals for the day's joiners reached nobody (all "wait"), the user: "这种也不发？"
test('after a quiet spell one card goes, then none until they write again', async () => {
  const t0 = 1e12, H = 36e5;
  // a batch long ago: one card once PACE.QUIET has passed since the last push
  const S = store();
  assert.equal(await paceGate(S, 'sky', t0), 'send');
  assert.equal(await paceGate(S, 'sky', t0 + 2 * H), 'wait');
  let wrote = 0; const said = async () => wrote;
  assert.equal(await paceGate(S, 'sky', t0 + PACE.QUIET, said), 'send');
  assert.equal(S.m.get('pace:sky').qn, t0 + PACE.QUIET);
  // a second only after they wrote since the first, and another QUIET after it
  assert.equal(await paceGate(S, 'sky', t0 + 3 * PACE.QUIET, said), 'wait');
  wrote = t0 + 2 * PACE.QUIET;
  assert.equal(await paceGate(S, 'sky', t0 + PACE.QUIET + H, said), 'wait');
  assert.equal(await paceGate(S, 'sky', t0 + 3 * PACE.QUIET, said), 'send');
  // a record from before 11-09 (shown cards, no "last"): its batch start counts, so the quiet card can go
  const S2 = store({ 'total:ros': 6 });
  assert.equal(await paceGate(S2, 'ros', t0), 'send');
  assert.equal(await paceGate(S2, 'ros', t0 + 1000), 'wait');
  const S3 = store({ 'pace:ros': { at: t0, n: 8 } });
  assert.equal(await paceRoom(S3, 'ros', t0 + PACE.QUIET - 1), 0);
  assert.equal(await paceRoom(S3, 'ros', t0 + PACE.QUIET), 1);
  // inside the first batch nothing changes
  const S4 = store();
  for (let i = 0; i < 8; i++) assert.equal(await paceGate(S4, 'new', t0 + i), 'send');
  assert.equal(S4.m.get('pace:new').qn, undefined);
  assert.equal(await paceGate(S4, 'new', t0 + 9), 'wait');
});

test('wired: cards already waiting get the quiet card from the job, one, nothing said about the rest', () => {
  assert.match(match, /if \(!opts\.dry\) rep\.quietCard = await paceQuiet\(env, deps, S, node, C\)/);
  const q = match.slice(match.indexOf('export async function paceQuiet'), match.indexOf('export async function paceWaiting'));
  assert.match(q, /if \(!c \|\| !\(await reachOf\(deps, c\)\)\?\.push\) continue;/);
  assert.match(q, /if \(prefs\.reach === "quiet"\) continue;/);
  assert.match(q, /releaseMore\(env, deps, node, h, c, zh, prefs, null, \{ n: 1, quiet: true \}\)/);
  assert.match(q, /if \(r\?\.sent\) await paceTake\(S, h, r\.sent, now\);/);
  const rm = match.slice(match.indexOf('export async function releaseMore'), match.indexOf('export async function paceQuiet'));
  assert.match(rm, /show = o\.n \|\| /);
  assert.match(rm, /const tell = o\.quiet \? 0 : left;/);
  assert.match(rm, /\.\.\.o\.quiet \? \{\} : \{ \[shownKey\(h, now\)\]: sent/);
});

// 11-09, the user: "网页如果刷新后应该收到push吧"
test('the web page shows what was held when it opens, without moving where they are reached', () => {
  // Routing and forwarding gates are exercised by relay-instant-routing*.test.mjs.
  const f = src.slice(src.indexOf('async function publicHeld'), src.indexOf('__name(publicHeld'));
  assert.match(f, /if \(!validIdentityWrite\(req\)\) return out\(\{ error: "forbidden" \}, 403\);/);
  assert.match(f, /if \(!\/\^web-\[a-z0-9\]\{6,16\}\$\/\.test\(contact\)\) return out\(\{ error: "session_required" \}, 401\);/);
  assert.match(f, /heldVisit\(contact\)/);
  assert.match(src, /async heldVisit\(contact\) \{\n(?:\s*\/\/.*\n)*\s*await this\.ctx\.storage\.put\(\"web:poll\", Date\.now\(\)\)\.catch\(\(\) => \{\}\);\n\s+let msg = null;\n\s+await this\.hHeld\(contact, async \(m\) => \{ msg = m; \}, \{ visit: true \}\);/);
  const hh = src.slice(src.indexOf('async hHeld(contact, onPart, o = {}) {'), src.indexOf('const got = await st.get(["conn:inbox", "conn:last", "conn:pending", "match:pending"]);'));
  assert.match(hh, /if \(h && !contact\.startsWith\("web-g"\)\) await ownerBind\(env, h, contact, this, \{ visit: !!o\.visit \}\);/);
  const page = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
  assert.match(page, /else if \(ROLE\) ask\(ROLE, true\);\n\s+else heldShow\(\);/);
  assert.match(page, /apiFetch\(API \+ '\/held'/);
  const w = readFileSync(new URL('../../relink-onepager/aie-site/worker.js', import.meta.url), 'utf8');
  assert.match(w, /u\.pathname !== "\/api\/handoff" && u\.pathname !== "\/api\/held"\) t\.hostname/);
});

// 11-27 walk (twice): a fresh claim on a new web contact set ownerc before anything moved, so what waited on the old
// entry stayed there ("已转达" to simmira, then "Nothing is waiting" on her new chat). One bind step for every arrival.
test('binding a member to a new entry brings what waited on the old one; a page open only takes from another web page', async () => {
  const f = src.slice(src.indexOf('async function ownerBind('), src.indexOf('__name(ownerBind'));
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const mk = () => {
    const kv = new Map(), boxes = new Map(), active = [];
    const box = (c) => { if (!boxes.has(c)) boxes.set(c, { inbox: [], pending: [], match: [] }); return boxes.get(c); };
    const thread = (c) => ({ connHandOver: async () => { const b = box(c); boxes.set(c, { inbox: [], pending: [], match: [] }); return b; }, connTakeOver: async (x) => { const b = box(c); b.inbox.push(...x.inbox); b.pending.push(...x.pending); b.match.push(...x.match); return x.inbox.length; } });
    const env = { RL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } }, PEOPLE_DB: {} };
    const run = new AsyncFunction('setActive', 'projectLog', 'connThread', 'contactKind', 'listOnClaim', 'env', 'h', 'contact', 'here', 'o', f.replace(/^async function ownerBind\(env, h, contact, here, o = \{\}\) \{/, '').replace(/\}\s*$/, ''));
    const bind = (h, c, o = {}) => run(async (_e, hh) => active.push(hh), { error() {} }, (_e, c2) => thread(c2), (c2) => c2.startsWith('web-') ? 'web' : 'im', async () => false, env, h, c, thread(c), o);
    return { kv, box, bind, active };
  };
  const a = mk();
  a.kv.set('ownerc:simmira', 'web-sold');
  a.box('web-sold').inbox.push({ text: '@qa-sim-yusen\nhi\n\n(via a network)' });
  assert.deepEqual(await a.bind('simmira', 'web-snew', { always: true }), { prev: 'web-sold', moved: 1 });
  assert.equal(a.kv.get('ownerc:simmira'), 'web-snew');
  assert.deepEqual([a.box('web-snew').inbox.length, a.box('web-sold').inbox.length, a.active], [1, 0, ['simmira']]);
  // a page that only opened: takes from another web page, where they are reached stays
  const b = mk();
  b.kv.set('ownerc:yusen', 'web-sa');
  b.box('web-sa').pending.push({ pair: 'p', other: 'simmira' });
  await b.bind('yusen', 'web-sb', { visit: true });
  assert.deepEqual([b.kv.get('ownerc:yusen'), b.box('web-sb').pending.length, b.active], ['web-sa', 1, []]);
  // ...but never takes what waits on their chat app
  const c = mk();
  c.kv.set('ownerc:yusen', '+15550001');
  c.box('+15550001').inbox.push({ text: 'x' });
  await c.bind('yusen', 'web-sb', { visit: true });
  assert.deepEqual([c.box('+15550001').inbox.length, c.box('web-sb').inbox.length], [1, 0]);
});

test('an @handle with hyphens in the newest message is the one STATE checks for a connection', () => {
  const re = new RegExp(src.match(/said\.matchAll\(\/(@\(\[a-z0-9_-\]\{2,40\}\))\/gi\)/)[1], 'gi');
  assert.deepEqual([...'@qa-sim-yusen Yes, one store. @jiangnanye-a555825, hi'.matchAll(re)].map((m) => m[1].replace(/-+$/, '')), ['qa-sim-yusen', 'jiangnanye-a555825']);
});

// 11-27 rerun: on a fresh claim the network's hello nudge ("要不要跟 simdaniel 说一句话？…") came before the answer to what
// they asked. What a person sent comes first; the network's own nudges come after the answer.
test('the network\'s nudges wait for the answer; what people sent still comes first', () => {
  const conn = readFileSync(new URL('../../relink-relay/live/network/connection.js', import.meta.url), 'utf8');
  assert.ok(conn.includes('await t.connDeliver(contact, text, { kind: "nudge", later: true }, null)'));
  assert.match(src, /\.\.\.pend\?\.later \? \{ later: true \} : \{\}/);
  assert.match(src, /if \(m\.later && !o\.visit\) \{ later\.push\(m\.text\); continue; \}/);
  const ib = src.slice(src.indexOf('  async inboundTurn('), src.indexOf('  async inboundTurnLogged('));
  assert.match(ib, /if \(onPart\) r = \{ \.\.\.r, reply: \[String\(r\?\.reply \|\| ""\)\.trim\(\), msg\]\.filter\(Boolean\)\.join\("\\n\\n"\) \};/);
  assert.match(ib, /else await this\.send\(contact, msg, FINDER\)/);
  assert.match(ib, /later: true \}\)\), \.\.\.await this\.ctx\.storage\.get\("conn:inbox"\)/);
});

// 11-27 walk: Daniel's reply in the thread was said as "will see it next time they're here" while Yusen's page was open
test('a line held for an open web page is said as sent: the page marks its polls', () => {
  assert.match(src, /async heldVisit\(contact\) \{\n(?:\s*\/\/.*\n)*\s*await this\.ctx\.storage\.put\("web:poll", Date\.now\(\)\)/);
  assert.match(src, /if \(contact\.startsWith\("web-"\)\) \{ const r = await hold\(\); return Date\.now\(\) - \(await this\.ctx\.storage\.get\("web:poll"\) \|\| 0\) < WEB_LIVE_MS \? "live" : r; \}/);
  assert.match(src, /var WEB_LIVE_MS = 150e3;/);
});

test('a poll of /conn or a thread marks the page open; what was shown first is not said again', () => {
  const pc = src.slice(src.indexOf('async function publicConn('), src.indexOf('__name(publicConn, '));
  assert.match(pc, /if \(req\.method === "GET"\) await thread\.connPollMark\(\)/);
  // (2.3, 11-29) on a message turn what waited comes after the answer, and the model is told it comes, so it is not said
  assert.match(src, /this\._heldNote = `Waiting for them, shown right after your answer \(never mention, repeat or summarise it; answer their newest message in full\)/);
  assert.match(src, /if \(this\._heldText\) S\.lines\.push\(`Shown to them at the start of this turn/);
});

test('a request that connected them is said as connected, not "sent", on the way to a chat app', () => {
  assert.match(src, /if \(c\?\.state === "open"\) need = \{ \.\.\.need, kind: "open" \};/);
  assert.match(src, /need\.kind === "open" \? \(zh \? "你们已经接通了。/);
});
