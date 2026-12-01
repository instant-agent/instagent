import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// the gate (relink-relay/live/index.js, 11-03, the user: "我们可以帮他找，找出来之后只告诉他大致有多少人（包括预制的那些人），
// 但他需要先把自己的资料补完，才能看到别人的上下文……他可以先做会议相关的东西"): someone without a confirmed bot of their own
// gets a search that says how many fit and nothing of who; the programme stays open; other people's bots wait.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const fn = src.slice(src.indexOf('function gateLine('), src.indexOf('__name(gateLine'));
const gateLine = new Function(`${fn}\nreturn gateLine;`)();

test('the gate no longer turns a people search into the archive', () => {
  assert.ok(!src.includes('gate-archive'));
  assert.ok(!/case "find_people": \{[^}]*if \(gated\)/.test(src));
});

test('behind the gate the search runs quietly on the whole reach and only the count goes out', () => {
  const at = src.indexOf('this.reach.findReach = {'), cut = src.indexOf('this.reach.pool = this.reach.pool.filter((x) => keep.has(x.handle))');
  assert.ok(at > 0 && at < cut);
  // it comes before "more", so an earlier list is not shown either
  assert.ok(src.indexOf('if (this.reach?.gated) {\n        // behind the gate (11-03)') < src.indexOf('} else if (d.more && prev?.rest?.length) {'));
  assert.match(src, /const cardsOn = !!this\.env\.RENDER && d\.action === "find" && !this\.reach\?\.gated/);
  assert.match(src, /route\.last === route\.active && !this\.reach\?\.gated\) \{/);
});

test('talking to someone else\'s bot still waits', () => {
  assert.match(src, /this\.reach\?\.gated && \(d\.action === "agents" \|\| d\.action === "agent" && !pool\.some/);
});

test('the line: how many, what opens them, and that the programme is open now', () => {
  assert.equal(gateLine(true, 7), '网络里有 7 位和这个相关。补完你自己的资料，就能看到他们是谁、他们的上下文；你这边补全了，别人也才知道要不要和你对接。直接把你的链接（主页、GitHub、论文、社交账号都行）或几句自我介绍发到这里就行。议程、讲者和他们讲了什么，现在就可以问。');
  assert.equal(gateLine(true, 0), '网络里暂时没找到和这个相关的人。');
  assert.match(gateLine(true), /^先补完你自己的资料，才能看到别人的上下文、给他们传话。/);
  assert.match(gateLine(false, 1), /^1 person in the network fit/);
  assert.match(gateLine(false, 3), /^3 people in the network fit this\. Complete your own material/);
});
