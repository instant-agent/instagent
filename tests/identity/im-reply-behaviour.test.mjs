// IM reply behaviour (11-30, the user: "我建议补一套行为测试 做"): the real relay runs (index.js, ContactThread in SQLite,
// KV) with a scripted model, and each case checks what the code does with a reply: who gets the words, what STATE tells
// the model, which language goes out. Not the source text. Every case is one the user hit on staging or AIE.
// Made-up people only: Mia Chen (the reader), Ana Reyes, Ben Okafor, and two "Lin Wei".
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const relay = fileURLToPath(new URL('../../relink-relay/live/', import.meta.url));
const NODE = 'neurips-2026';
export const P = {
  mia: { handle: 'miachen', name: 'Mia Chen', contact: '+15550100001' },
  ana: { handle: 'anareyes', name: 'Ana Reyes', contact: '+15550100002' },
  ben: { handle: 'benokafor', name: 'Ben Okafor', contact: '+15550100003' },
  lw1: { handle: 'linwei', name: 'Lin Wei', contact: '+15550100004' },
  lw2: { handle: 'linwei-sh', name: 'Lin Wei', contact: '+15550100005' },
};
const pair = (a, b) => [a, b].sort().join('|');

// the model: the harness gets the next scripted step (JSON with calls / say), and every harness prompt is kept, so a
// case can read the STATE the code wrote; anything else (cards, judges) gets an empty answer; Jev is down (decide not ok)
const MODEL = `
  import { WorkerEntrypoint } from 'cloudflare:workers';
  let steps = [], prompts = [];
  export default class extends WorkerEntrypoint {
    async fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === '/script') { steps = await req.json(); prompts = []; return new Response('ok'); }
      if (u.pathname === '/prompts') return Response.json(prompts);
      if (u.pathname === '/gave') return Response.json(globalThis.gave || []);
      return new Response('no', { status: 404 });
    }
    chat(req) {
      const sys = String(req?.messages?.[0]?.content || ''), body = String(req?.messages?.[1]?.content || '');
      if (/Call yourself that and nothing else/.test(sys) && body.startsWith('STATE:')) {
        prompts.push(body);
        const s = steps.length ? steps.shift() : { say: 'ok' };
        globalThis.gave = [...globalThis.gave || [], { n: req.messages.length, last: String(req.messages.at(-1)?.content || "").slice(0, 900), s }];
        return { ok: true, text: JSON.stringify(s) };
      }
      return { ok: true, text: '{}' };
    }
    chatStream() { return new Response('ok\\0END:stop').body; }
    decide() { return { ok: false }; }
  }`;

export async function rig(t, bindings = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'im-reply-'));
  const sent = [];
  let n = 0;
  const mf = new Miniflare({
    kvPersist: join(directory, 'kv'), durableObjectsPersist: join(directory, 'do'),
    workers: [
      { modules: true, modulesRoot: relay, scriptPath: relay + 'index.js', name: 'relay',
        modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
        durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true } },
        kvNamespaces: ['RL'], serviceBindings: { BIO_LLM: 'model' },
        // (KNOCK_MERGE off: a request goes at once instead of waiting a few minutes for others to merge with it)
        bindings: { HARNESS: 'on', KNOCK_MERGE: 'off', LOOP_API_KEY: 'fixture-loop', OPS_KEY: 'fixture-ops', WEBHOOK_SECRET: 'fixture-hook', ...bindings },
        outboundService: async (req) => {
          const u = new URL(req.url);
          if (u.hostname === 'a.loopmessage.com' && u.pathname.includes('/message/send')) {
            const b = await req.json();
            const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
            sent.push({ to: b.contact, text: b.text || '', attachments: b.attachments || [], id });
            return Response.json({ success: true, message_id: id });
          }
          return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
        } },
      { name: 'model', compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', modules: true, script: MODEL },
    ],
  });
  t.after(async () => { await mf.dispose(); await rm(directory, { recursive: true, force: true }); });
  const kv = await mf.getKVNamespace('RL');
  const ns = await mf.getDurableObjectNamespace('CONTACT', 'relay');
  const model = await mf.getWorker('model');
  const thread = (name) => ns.get(ns.idFromName(name));
  const people = Object.values(P);
  await kv.put('dir', JSON.stringify(people.map((p) => ({ handle: p.handle, name: p.name, affiliation: p.handle === 'linwei-sh' ? 'Fudan University' : 'Example Lab', event: NODE }))));
  await kv.put(`node:${NODE}:members`, JSON.stringify(people.map((p) => ({ handle: p.handle, role: 'attendee', status: 'claimed' }))));
  for (const p of people) {
    await kv.put(`owner:${p.contact.replace(/\D/g, '').slice(-11)}`, p.handle);
    await kv.put(`ownerc:${p.handle}`, p.contact);
    await thread(p.contact).joinNode(NODE, 'loop', null, '', true);
  }
  // what the Loop webhook queues for a message on the production path (with the identity service: imEnqueue's im), so
  // the turn runs as imTurn does there; a reply carries the message it answers, a tapback is a ❤️ marked react
  const push = (p, text, replyTo, extra = {}) => thread(p.contact).enqueue(p.contact, text, replyTo, [], null, 'imessage',
    { kind: 'loop', chat: p.contact, channel: 'imessage', attachments: [], threadRef: replyTo, ...extra });
  // the queue runs on the thread's alarm: wait for something to go out, then until nothing more does for a while
  const settle = async (from, quiet = 1500, max = 30000) => {
    const t0 = Date.now(); let k = sent.length, still = 0;
    while (Date.now() - t0 < max) {
      await new Promise((z) => setTimeout(z, 250));
      if (sent.length !== k) { k = sent.length; still = 0; } else if (sent.length > from && (still += 250) >= quiet) return;
    }
  };
  return {
    mf, kv, sent, thread, settle,
    say: async (p, text, replyTo = null) => { const n0 = sent.length; await push(p, text, replyTo); await settle(n0); },
    tap: async (p, msgId, pic = null) => { const n0 = sent.length; await push(p, '\u2764\uFE0F', msgId, { react: true, ...pic ? { reactPic: pic } : {} }); await settle(n0); },
    script: (steps) => model.fetch('http://model/script', { method: 'POST', body: JSON.stringify(steps) }),
    prompts: async () => (await model.fetch('http://model/prompts')).json(),
    open: (a, b) => thread(`conn|${pair(a.handle, b.handle)}`).connJoinOpen(a.handle, b.handle, { [a.handle]: { name: a.name }, [b.handle]: { name: b.name } }, 'test'),
    pair: (a, b) => pair(a.handle, b.handle),
    to: (p) => sent.filter((s) => s.to === p.contact),
  };
}

const via = (from) => `@${from.handle}\nA question about agent context.\n\n(via a network)`;
const chatLine = (r, reader, from) => r.thread(reader.contact).connSend(reader.contact, via(from), { pair: r.pair(reader, from), other: from.handle, kind: 'chat' });
const lastId = (r, p) => r.to(p).at(-1)?.id;

// a card picture as the find path sends it on iMessage (one message per person's picture, /api/d/<deck>/c<i>.jpg), its
// deck as the E3 renderer (11-29, 82efdbb8) writes it: the people in it, and cards with nothing of their own
const e3Deck = async (r, people) => {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  await r.kv.put(`deck:${id}`, JSON.stringify({ kind: 'e3', handle: '', question: 'agent context', people: people.map((p) => ({ handle: p.handle, name: p.name })), cards: people.map(() => ({})), at: new Date().toISOString() }));
  return id;
};
const sendPic = async (r, reader, deck, i) => { await r.thread(reader.contact).connSend(reader.contact, `[[img:/api/d/${deck}/c${i}.jpg]]`, null); return lastId(r, reader); };

// 11-30, staging (Haiyang Shen's card): "什么是基准强暴露" as a reply to the morning's person card got a programme search;
// since the E3 pictures no reply on a card was tied to its person
test('1. a reply to an E3 person card is about that person', async (t) => {
  const r = await rig(t);
  const deck = await e3Deck(r, [P.ana]);
  const card = await sendPic(r, P.mia, deck, 0);
  await r.script([{ say: 'ok' }]);
  await r.say(P.mia, '什么是上下文压缩', card);
  const st = (await r.prompts())[0] || '';
  assert.match(st, /reply, in their app, to the network's message about @anareyes \(Ana Reyes\)/, 'STATE says the reply is about Ana, whose card it answers');
});

// 11-09 / 11-27 (AIE, hearts on person cards): a ❤️ on one person's picture is a request to meet that person
test('2. a tapback on one person picture of several sends the request to that person', async (t) => {
  const r = await rig(t);
  const deck = await e3Deck(r, [P.ana, P.ben]);
  await sendPic(r, P.mia, deck, 0);
  const benPic = await sendPic(r, P.mia, deck, 1);
  await r.script([{ say: '' }]);
  await r.tap(P.mia, benPic);
  assert.ok(r.to(P.ben).length > 0, 'Ben gets the request');
  assert.equal(r.to(P.ana).length, 0, 'Ana gets nothing');
});

// 11-30, staging (Miguel vs Vincent): "It's interesting", a reply in iMessage to a line passed on from one person, went to
// the person of the open chat. The message replied to decides, whatever the model picks.
test('3. a reply to a line from A goes to A, while the open chat is B and the model picks B', async (t) => {
  const r = await rig(t);
  await r.open(P.mia, P.ana); await r.open(P.mia, P.ben);
  await chatLine(r, P.mia, P.ana); const fromAna = lastId(r, P.mia);
  await chatLine(r, P.mia, P.ben);
  await r.script([{ calls: [{ tool: 'tell', args: { to: '@benokafor', text: "It's interesting" } }] }, { say: '' }]);
  await r.say(P.mia, "It's interesting", fromAna);
  const st = (await r.prompts())[0] || '';
  assert.match(st, /reply, in their app, to a message from[^\n]*Ana Reyes/, 'STATE names the sender of the message replied to');
  assert.ok(r.to(P.ana).some((m) => m.text.includes("It's interesting")), 'Ana gets the words');
  assert.ok(!r.to(P.ben).some((m) => m.text.includes("It's interesting")), 'Ben does not');
});

// 11-29, staging (qsx answering @peng's request): a reply on a request card answers the person who sent it
test('4. a reply to a request card from A reaches A', async (t) => {
  const r = await rig(t);
  await r.thread(P.ana.contact).connKnockAdmin(P.ana.contact, P.ana.handle, P.mia.handle, 'Would love to compare notes on agent memory.', false);
  await r.settle(0);
  const card = lastId(r, P.mia);
  assert.ok(card, 'Mia got the request');
  await r.script([{ calls: [{ tool: 'tell', args: { to: '@benokafor', text: '找我啥事' } }] }, { say: '' }]);
  await r.say(P.mia, '找我啥事', card);
  assert.ok(r.to(P.ana).some((m) => m.text.includes('找我啥事')), 'Ana gets the answer');
  assert.ok(!r.to(P.ben).some((m) => m.text.includes('找我啥事')), 'nobody else does');
});

const zhIn = (t) => /[㐀-鿿]/.test(t);
const said = (r, p, from) => r.to(p).slice(from).map((m) => m.text).join('\n');

// 11-29, staging (qsx): requests held for someone's digest came as one summary, and a reply on it was nobody's. Now a
// reply on a summary of several people asks which one; nothing goes to the person the model guessed
test('5. a reply to a digest summary of two people asks which one and sends nothing', async (t) => {
  const r = await rig(t);
  await r.kv.put(`prefs:${P.mia.handle}`, JSON.stringify({ notify: 'digest', when: ['hour'] }));
  await r.open(P.mia, P.ben);
  await r.thread(P.ana.contact).connKnockAdmin(P.ana.contact, P.ana.handle, P.mia.handle, 'Agent memory?', false);
  await r.thread(P.lw1.contact).connKnockAdmin(P.lw1.contact, P.lw1.handle, P.mia.handle, 'Eval infra?', false);
  const n0 = r.sent.length;
  await r.thread(P.mia.contact).digestFlush();
  await r.settle(n0);
  const summary = lastId(r, P.mia);
  assert.ok(summary && r.sent.length > n0, 'the summary went out');
  const before = r.sent.length;
  await r.script([{ calls: [{ tool: 'tell', args: { to: '@benokafor', text: 'sounds good' } }] }, { say: '' }]);
  await r.say(P.mia, 'sounds good', summary);
  const st = (await r.prompts())[0] || '';
  assert.match(st, /to a summary with/, 'STATE says the reply is on a summary and who is in it');
  for (const p of [P.ana, P.lw1, P.ben]) assert.ok(!r.to(p).some((m) => m.text.includes('sounds good')), `${p.name} gets nothing`);
  assert.match(said(r, P.mia, 0).slice(-400), /Which one is this for|是给哪一位/, 'Mia is asked which one');
  assert.ok(r.sent.length > before);
});

// 11-29, staging (qsx: "给 @peng 回复" went to @pengyi-fs, another "Yi Peng"): an @handle they wrote is that account or
// no one
test('6. an @handle that is not found, with a same-named person in touch: nothing sent, they are told', async (t) => {
  const r = await rig(t);
  await r.open(P.mia, P.lw1);
  await r.say(P.mia, 'hi');
  await r.script([{ calls: [{ tool: 'tell', args: { to: '@linwei', text: '明天见' } }] }, { say: '' }]);
  const n0 = r.sent.length;
  await r.say(P.mia, '给 @linwei-bj 回复，明天见');
  assert.ok(!r.to(P.lw1).some((m) => m.text.includes('明天见')), 'the lookalike gets nothing');
  assert.ok(!r.to(P.lw2).some((m) => m.text.includes('明天见')));
  assert.match(said(r, P.mia, n0), /没找到 @linwei-bj|couldn't find @linwei-bj/, 'Mia is told it was not found');
});

// 11-30, the user: "handle或名字一定要高置信": a name two people have is asked about, never picked
test('7. a bare name two people share: asked which one, nothing sent', async (t) => {
  const r = await rig(t);
  await r.open(P.mia, P.lw1); await r.open(P.mia, P.lw2);
  await r.script([{ calls: [{ tool: 'tell', args: { to: 'Lin Wei', text: 'see you tomorrow' } }] }, { say: '' }]);
  const n0 = r.sent.length;
  await r.say(P.mia, 'tell Lin Wei see you tomorrow');
  assert.ok(!r.to(P.lw1).length && !r.to(P.lw2).length, 'neither Lin Wei gets anything');
  const back = said(r, P.mia, n0);
  assert.match(back, /@linwei\b/); assert.match(back, /@linwei-sh/);
  assert.match(back, /Which one|是哪一位/);
});

// 11-29, staging (qsx writes Chinese, got @peng's request in English): a request card is in the language its receiver
// last wrote to the agent in, before the app's setting
test('8. a request card reaches a Chinese writer in Chinese, though their setting says English', async (t) => {
  const r = await rig(t);
  await r.script([{ say: '好的' }]);
  await r.say(P.lw2, '你好，帮我看看有什么活动');
  await r.thread(P.lw2.contact).setLang('en');
  const n0 = r.sent.length;
  await r.thread(P.ana.contact).connKnockAdmin(P.ana.contact, P.ana.handle, P.lw2.handle, 'Would love to talk evals.', false);
  await r.settle(n0);
  const card = said(r, P.lw2, n0);
  assert.ok(card, 'the request reached them');
  assert.ok(zhIn(card.replace(/Would love to talk evals\.|Ana Reyes|Example Lab/g, '')), `in Chinese: ${card.slice(0, 120)}`);
});

// 11-30, staging (Miguel vs Vincent): "yes" got "已转达…", "It's interesting" in the same Chinese thread got "Passed
// on…": what is said back about words passed on stays in the thread's language
test('9. receipts for short English replies in a Chinese thread stay Chinese', async (t) => {
  const r = await rig(t);
  await r.open(P.mia, P.ana);
  await r.script([{ say: '好的' }]);
  await r.say(P.mia, '你好，最近有人找我吗');
  for (const words of ['yes', "It's interesting"]) {
    await chatLine(r, P.mia, P.ana); const line = lastId(r, P.mia);
    await r.script([{ calls: [{ tool: 'tell', args: { to: '@anareyes', text: words } }] }, { say: '' }]);
    const n0 = r.sent.length;
    await r.say(P.mia, words, line);
    assert.ok(r.to(P.ana).some((m) => m.text.includes(words)), `Ana gets "${words}"`);
    const back = said(r, P.mia, n0);
    assert.ok(zhIn(back), `the receipt for "${words}" is Chinese: ${back.slice(0, 120)}`);
  }
});

// 11-30, the user on instagent's Feishu bot "a network": its first answer said "AIE Shanghai". A Feishu app other than
// AIE's has only its own setup (imcfg:feishu:<app>), never the channel's (imcfg:feishu, AIE's): the default event
test('10. a new contact of another Feishu app joins the default event, not AIE Shanghai', async (t) => {
  const r = await rig(t);
  await r.kv.put('imcfg:feishu', JSON.stringify({ node: 'aie-shanghai-2026' }));
  const c = 'feishu:instagent:ou_fixture0001';
  await r.thread(c).ensureNode('feishu', 'instagent');
  assert.deepEqual(await r.thread(c).nodesOf(), [NODE]);
  // AIE's own app (no app key) still takes the channel's setup
  const a = 'feishu:ou_fixture0002';
  await r.thread(a).ensureNode('feishu', '');
  assert.deepEqual(await r.thread(a).nodesOf(), ['aie-shanghai-2026']);
});
