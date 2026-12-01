// 11-06, the user: "请求合并成一条" — requests to one person within KNOCK_MERGE_MS go as one message; one alone as it was
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { digestDue, digestText, KNOCK_MERGE_MS } from '../../relink-relay/live/digest.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a request waits KNOCK_MERGE_MS for the ones that come with it', () => {
  assert.equal(digestDue([{ at: 1000, kind: 'knock' }], ['merge'], 2000), 1000 + KNOCK_MERGE_MS);
  assert.equal(KNOCK_MERGE_MS, 120000);
});

test('several requests read as one message naming them', () => {
  const t = digestText([{ kind: 'knock', line: '李子玄 想认识你' }, { kind: 'knock', line: 'Tim 想认识你' }, { kind: 'knock', line: 'Aiden 想认识你' }], true);
  assert.match(t, /^有 3 个人想认识你：/);
  assert.match(t, /1\. 李子玄 想认识你\n2\. Tim 想认识你\n3\. Aiden 想认识你/);
  assert.match(digestText([{ kind: 'knock', line: 'a' }, { kind: 'chat', pair: 'x', line: 'b' }], true), /^这段时间攒下 2 条/);
  // only requests: a row is the person and their words, not "Someone would like to meet you:" again
  const en = digestText([{ kind: 'knock', text: 'Someone would like to meet you: Ann (@ann · Acme)\n"about evals"\n\nYou can take their messages' }, { kind: 'knock', text: 'Someone would like to meet you: Bo (@bo · Lab)\n\nYou can' }], false);
  assert.match(en, /^2 people would like to meet you:\n\n1\. Ann \(@ann · Acme\) "about evals"\n2\. Bo \(@bo · Lab\)\n\nSay "accept all"/);
  // a mixed digest keeps it: there the row has to say what it is
  assert.match(digestText([{ kind: 'knock', text: 'Someone would like to meet you: Ann' }, { kind: 'chat', pair: 'x', line: 'b' }], false), /1\. Someone would like to meet you: Ann/);

});

test('the relay holds requests with no choice made, and sends one alone as it was', () => {
  assert.ok(src.includes('const merge = !cad && pend?.kind === "knock" && env.KNOCK_MERGE !== "off" ? { when: ["merge"] } : null;'));
  assert.ok(src.includes('if (!merging && (now - inAt < 10 * 6e4'));
  assert.ok(src.includes('rest.length === 1 && rest[0].kind === "knock" && (d.when || []).includes("merge")'));
});

// 11-06, intercontext-66: Ming Jing's "Accept" to his one live request was asked "which one?"
test('knock_answer: only live requests count, one answers a bare accept, "all" answers every one', () => {
  assert.ok(src.includes('c?.state === "knock" && c.from === x.other && c.expires > Date.now() ? x : null'));
  assert.ok(src.includes('(pk && live.find((x) => x.other === pk)) || (live.length === 1 ? live[0] : null)'));
  assert.ok(src.includes('or "all" for every request waiting (都同意 / accept all)'));
  assert.match(digestText([{ kind: 'knock', line: 'a' }, { kind: 'knock', line: 'b' }], true), /回"都同意"全部接通/);
});
