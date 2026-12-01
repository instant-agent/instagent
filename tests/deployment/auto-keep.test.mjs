import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-05, the user: "每个人后续 chat 里面相关的（比如他跟别人聊，或者他新的表达），就自动加到他的上下文…里面就好了": a built bot's
// owner's own expression in the chat (the harness tool says which turns: want, a search, a knock, tell, tell_table, an
// answer to the network) is kept whole on their thread and, ten minutes after the last such turn, written onto their bot
// as its "own words" source, digested again, and the event room hears of it. Words to others are theirs, marked; nobody
// else's words are ever in it.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const grab = (from, to) => { const a = src.indexOf(from); assert.ok(a > 0, from); const b = src.indexOf(to, a); assert.ok(b > a, to); return src.slice(a, b); };
const helpers = grab('var KEEP_TOOLS = ', '// An answer that must be JSON');
const methods = grab('  async keepOnBot(h, text, zh) {', '  async wantSay(');

function load(deps) {
  return new Function('deps', `const { ownerOf, doStub, pulse, pulseWho, upsertListed, eroomEvent, IM_NODE } = deps;\n${helpers}\nreturn { Thread: class { ${methods} }, KEEP_WAIT_MS, keepSource };`)(deps);
}

function world({ owner = 'ming', items = [] } = {}) {
  const calls = { replace: [], digest: 0, listed: [], room: [], pulse: [] };
  const deps = {
    ownerOf: async () => owner,
    doStub: (ns, h) => ({
      profile: async () => ({ name: 'Ming', sourceIndex: [{ id: 'S1', label: 'Papers' }] }),
      replaceSource: async (s) => { calls.replace.push({ h, ...s }); return { id: 'S2', replaced: false }; },
      digest: async (force) => { calls.digest++; assert.equal(force, true); return { blurb: 'b', summary: 's' }; },
    }),
    pulse: async (env, e) => { calls.pulse.push(e); },
    pulseWho: (c) => `who:${c}`,
    upsertListed: async (env, e) => { calls.listed.push(e.handle); },
    eroomEvent: async (env, node, ev) => { calls.room.push({ node, ...ev }); },
    IM_NODE: 'aie-shanghai-2026',
  };
  const { Thread, KEEP_WAIT_MS, keepSource } = load(deps);
  const kv = new Map();
  let alarm = null, alarmSets = 0;
  const rows = items.map((r, i) => ({ id: i + 1, at: 1000 + i, who: '', ...r }));
  const storage = {
    get: async (k) => kv.get(k),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) kv.set(a, b); else kv.set(k, v); },
    delete: async (k) => kv.delete(k),
    getAlarm: async () => alarm,
    setAlarm: async (t) => { alarm = t; alarmSets++; },
    sql: {
      exec(q, ...a) {
        let out = rows;
        if (/role = 'user'/.test(q)) out = out.filter((r) => r.role === 'user');
        if (/id < \?/.test(q)) out = out.filter((r) => r.id < a[0]);
        if (/id = \?/.test(q)) out = out.filter((r) => r.id === a[0]);
        return { toArray: () => out.map((r) => ({ ...r })) };
      },
    },
  };
  const t = new Thread();
  t.env = { PERSON: {}, CONTACT: {} };
  t.ctx = { storage };
  t.pulseCh = async () => 'imessage';
  // one turn: their message recorded, the tools the harness used, then what the turn ends with (inbound -> keepMark)
  t.turn = async (text, tools, during) => {
    rows.push({ id: rows.length + 1, at: Date.now(), role: 'user', who: '', text });
    t._uid = rows.length; t._owner = undefined; t._keepTurn = false;
    if (during) await during(t);
    return t.keepMark('web-m1', tools);
  };
  t.addRow = (r) => rows.push({ id: rows.length + 1, at: Date.now(), who: '', ...r });
  return { t, kv, calls, alarm: () => alarm, fire: () => { alarm = null; }, alarmSets: () => alarmSets, KEEP_WAIT_MS, keepSource };
}

test('the keep is wired: after each turn, at the alarm\'s end, and for words passed on', () => {
  assert.match(src, /const r = await this\.inboundTurn\(contact, text, threadRef, onPart, att, sender, onStatus\);\n[^\n]*\n    await this\.keepMark\(contact, this\._ptools \|\| \[\]\)/);
  assert.match(src, /if \(!await this\.ctx\.storage\.get\("inflight"\)\) await this\.keepArm\(\)/);
  assert.match(src, /await this\.keepSaid\(to\.startsWith\("c:"\) \? tn : `\$\{tn\} \(@\$\{to\}\)`, text\)/);
  assert.match(src, /if \(tool === "tell_table"\) \{ await matchTellAll\([^\n]*await this\.keepSaid\(/);
  assert.match(src, /await this\.connKnockSend\(me, pk, note, zh, say, asked, \{ \.\.\.fromCtx \? \{ ctx: true \} : \{\}, \.\.\.tname\[pk\] \? \{ name: tname\[pk\] \} : \{\} \}\);\n      await this\.keepSaid\(toWho, mine\)/);
  assert.match(src, /this\._owner = me \|\| null;/);
});

test('an owner\'s own expression schedules one keep, ten minutes on', async () => {
  const w = world();
  const t0 = Date.now();
  assert.equal(await w.t.turn('我现在在做 agent 支付的风控，想认识做稳定币结算的人', ['want']), true);
  assert.equal(w.alarmSets(), 1);
  assert.ok(w.alarm() >= t0 + w.KEEP_WAIT_MS && w.alarm() <= Date.now() + w.KEEP_WAIT_MS);
  assert.equal(w.kv.get('keep:contact'), 'web-m1');
  assert.deepEqual(w.kv.get('keep:words').map((x) => x.t), ['我现在在做 agent 支付的风控，想认识做稳定币结算的人']);
  assert.equal(w.calls.replace.length, 0, 'nothing written before it is due');
});

test('several turns merge into one keep, run once when the last one is ten minutes old', async () => {
  const w = world();
  await w.t.turn('I run evals for coding agents at a small lab', ['want']);
  const first = w.alarm();
  // two minutes later, another
  const now = Date.now;
  try {
    Date.now = () => now() + 12e4;
    await w.t.turn('looking for people building agent sandboxes', ['find_people']);
    assert.equal(w.alarmSets(), 1, 'the alarm already set comes first');
    assert.ok(w.kv.get('keep:due') >= first + 12e4);
    // the first alarm fires: not due yet, set again for the last turn's time
    Date.now = () => first;
    w.fire();
    await w.t.keepArm();
    assert.equal(w.calls.replace.length, 0);
    assert.equal(w.alarm(), w.kv.get('keep:due'));
    Date.now = () => w.kv.get('keep:due');
    w.fire();
    await w.t.keepArm();
  } finally { Date.now = now; }
  assert.equal(w.calls.replace.length, 1);
  assert.equal(w.calls.replace[0].text, 'I run evals for coding agents at a small lab\n\nlooking for people building agent sandboxes');
  assert.equal(w.kv.get('keep:due'), undefined);
  await w.t.keepArm();
  assert.equal(w.calls.replace.length, 1, 'once');
});

test('a WiFi question does not schedule a keep, nor does a turn of someone without a bot', async () => {
  const w = world();
  assert.equal(await w.t.turn('what is the wifi password here?', ['reply']), false);
  assert.equal(await w.t.turn('when is the next talk in hall B?', []), false);
  assert.equal(w.kv.get('keep:due'), undefined);
  assert.equal(w.alarmSets(), 0);
  const n = world({ owner: null });
  assert.equal(await n.t.turn('I build agent sandboxes and want investors', ['want']), false);
  assert.equal(n.kv.get('keep:due'), undefined);
});

test('words to others are included, marked with whom; others\' words never', async () => {
  const w = world({ items: [
    { role: 'user', text: 'I lead the infra team at a robotics startup in Shenzhen' },
    { role: 'user', text: 'wifi?' },
    { role: 'out', text: 'Ann: we only fund seed rounds in Europe' },
    { role: 'tool', who: 'tell', text: '{"to":"@ann"} -> Sent to Ann.' },
  ] });
  await w.t.turn('tell Ann I would love to compare notes on sim2real', ['tell'], async (t) => {
    t.addRow({ role: 'out', text: 'Ann (via a network): sure, find me at the booth' });
    await t.keepSaid('Ann Lee (@ann)', 'I would love to compare notes on sim2real');
  });
  await w.t.keepRun();
  const text = w.calls.replace[0].text;
  assert.equal(text, [
    'I lead the infra team at a robotics startup in Shenzhen',
    'tell Ann I would love to compare notes on sim2real',
    '(said to Ann Lee (@ann)) I would love to compare notes on sim2real',
  ].join('\n\n'));
  assert.doesNotMatch(text, /seed rounds|find me at the booth|Sent to Ann|wifi/);
  // Chinese: marked the same way
  assert.equal(w.keepSource([{ at: 2, t: '明天一起吃饭？', to: '王一 (@wangyi)' }, { at: 1, t: '我做具身智能' }], true), '我做具身智能\n\n（对 王一 (@wangyi) 说）明天一起吃饭？');
  // words passed on count as their turn even when the tool list is empty (a reply typed as "回：…")
  const v = world();
  assert.equal(await v.t.turn('回：好的，下午三点展台见', [], (t) => t.keepSaid('Bo', '好的，下午三点展台见')), true);
});

test('the keep writes the source, digests, lists, pushes the room update and a pulse row', async () => {
  const w = world();
  await w.t.turn('我们在做多模态 RAG，下个月开源', ['want']);
  w.t.ctx.storage.put('node', 'aie-shanghai-2026');
  w.t.ctx.storage.put('h:zh', true);
  const r = await w.t.keepRun();
  assert.deepEqual(r, { bot: 'ming', own: 1, to: 0 });
  assert.deepEqual(w.calls.replace, [{ h: 'ming', label: '聊天里的原话', text: '我们在做多模态 RAG，下个月开源' }]);
  assert.equal(w.calls.digest, 1);
  assert.deepEqual(w.calls.listed, ['ming']);
  assert.deepEqual(w.calls.room, [{ node: 'aie-shanghai-2026', kind: 'update', h: 'ming' }]);
  const p = w.calls.pulse.at(-1);
  assert.equal(p.kind, 'tool');
  assert.deepEqual(p.tools, ['keep']);
  assert.equal(p.who, 'who:web-m1');
  assert.equal(p.handle, 'ming');
});
