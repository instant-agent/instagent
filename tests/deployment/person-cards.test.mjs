import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PIC_CHANNELS } from '../../relink-relay/live/match.js';
import { legacySys } from '../../relink-relay/live/context/person-prompts.js';
import { feishuMedia } from '../../relink-relay/live/instant/feishu.js';

// person cards (11-04): an AIE person's card is made from their own event, never NeurIPS's; Feishu gets the pictures too
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const msrc = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const cardsSrc = readFileSync(new URL('../../relink-relay/live/context/person-cards.js', import.meta.url), 'utf8');
const cardsCut = (from, to) => { const a = cardsSrc.indexOf(from), b = cardsSrc.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, from); return cardsSrc.slice(a, b); };

test('a person card says their own event, and NeurIPS only for someone whose event is NeurIPS', async () => {
  // the card code moved to context/person-cards.js and instant/answer-cards.js (11-29)
  const all = [src, cardsSrc, readFileSync(new URL('../../relink-relay/live/instant/answer-cards.js', import.meta.url), 'utf8')].join('\n');
  assert.ok(!/looking for at NeurIPS|present at NeurIPS/.test(all.replace(/\/\/.*$/gm, '')), 'no NeurIPS framing left in the card prompts');
  assert.ok(!all.includes("one answer from a researcher's bot"));
  const NODE_DEFAULT = 'neurips-2026';
  const make = (id, label, prefs) => new Function('__name', 'focusNode', 'focusLabel', 'aimsOf', 'NODE_DEFAULT', `${cardsCut('async function cardEvent(env, h, prof, extra) {', '\n  }\n')}\n}\nreturn cardEvent;`)(
    (f) => f, async () => ({ id }), async () => label, (p) => p.aims || [], NODE_DEFAULT);
  const env = { RL: { get: async () => ({ aims: [{ k: 'meet', t: '找做 agent 记忆的人' }] }) } };
  const prof = { name: 'Test Person', affiliation: 'Lab', city: 'Atlanta' };
  const extra = { tp: { seeks: [{ aspect: 'hiring', topic: 'RL researchers' }] } };
  const aie = await make('aie-shanghai-2026', 'AI Engineer Shanghai 2026')(env, 'tp', prof, extra);
  assert.equal(aie.looking, 'Says they are looking for at AI Engineer Shanghai 2026: meet: 找做 agent 记忆的人');
  assert.equal(aie.head, 'Test Person | Lab', 'no NeurIPS venue city for an AIE person');
  assert.ok(!JSON.stringify(aie).includes('RL researchers'), "NeurIPS's onboarding answers stay out");
  const nips = await make(NODE_DEFAULT, 'NeurIPS 2026')(env, 'tp', prof, extra);
  assert.equal(nips.looking, 'Says they are looking for at NeurIPS 2026: hiring: RL researchers');
  assert.equal(nips.head, 'Test Person | Lab | presents in Atlanta');
});

test('a match card reaches Feishu with person cards, and as text when no picture goes out', async (t) => {
  assert.deepEqual(PIC_CHANNELS, ['imessage', 'whatsapp', 'feishu', 'wxkf', 'dingtalk']);
  assert.match(msrc, /const pics = how\?\.push && PIC_CHANNELS\.includes\(how\.ch\)/);
  assert.match(msrc, /people, plain: withLead\(await decorate\(S, p, h, matchCard\(p, h, text, zh, null, roles\), zh\)\)/);
  assert.match(src, /if \(!log\?\.sent && pend\.plain\) await feishuText\(this\.env, im, this\.out\(pend\.plain\)\);/);
  const sent = [];
  const cached = new Map([['feishu:tat', 'local-test'], ['feishu:img:deckimg:abcdef0123:c0:jpg', 'k:deckimg:abcdef0123:c0:jpg']]);
  t.mock.method(globalThis, 'fetch', async (url, req) => {
    assert.equal(new URL(url).pathname, '/open-apis/im/v1/messages');
    const msg = JSON.parse(req.body);
    assert.equal(msg.receive_id, 'oc_test');
    sent.push([msg.msg_type, JSON.parse(msg.content).image_key]);
    return Response.json({ data: { message_id: 'sent' } });
  });
  const n = await feishuMedia({ RL: { get: async (key) => cached.get(key) } }, { kind: 'feishu', chat: 'oc_test' }, ['https://aie.and.bot/d/abcdef0123/abcdef0123-c0.jpg', 'https://aie.and.bot/d/abcdef0123/abcdef0123-c1.jpg', 'https://x.example/other.png']);
  assert.equal(n, 1);
  assert.deepEqual(sent, [['image', 'k:deckimg:abcdef0123:c0:jpg']]);
});

test('a NeurIPS session is said only to someone who shares NeurIPS, in every answer prompt', () => {
  const person = { name: 'Sample', session: 'Fixture session' };
  const prompt = nodes => legacySys(person, person.name, false, { nodes }, {}, '', '', '');
  assert.doesNotMatch(prompt(['aie']), /Fixture session/);
  assert.match(prompt(['neurips-2026']), /At NeurIPS 2026: Fixture session/);
  assert.match(src, /const nl = g\?\.shared\.includes\(NODE_DEFAULT\) && \(e\.session \|\| e\.city\)/);
});
