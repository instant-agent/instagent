import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PULSE_PAGE } from '../../relink-relay/live/pulse.js';
import { ConnectionPair } from '../../relink-relay/live/network/connection.js';

// the ops board's first tab (11-05, the user: "已经有 bot 或者能创建 bot、但没有 commit 的这些人…把我们现在这个匹配和他们相互
// 到底建联的情况，包括双方建联的数量，加到 Dashboard 里面，放在第一个")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const pulse = readFileSync(new URL('../../relink-relay/live/pulse.js', import.meta.url), 'utf8');

test('a pair object reports every request to meet and every connection', async () => {
  for (const action of ['mutual', 'accept', 'decline', 'later']) {
    const events = [], records = new Map();
    const pair = new ConnectionPair({ get: (k) => records.get(k), put: (k, v) => records.set(k, v), getAlarm: async () => null, setAlarm: async () => {} }, (event) => events.push(event));
    await pair.knock('alice', 'edward', 'Hi', {}, 'suggestion');
    if (action === 'mutual') await pair.knock('edward', 'alice', 'Hi', {});
    else await pair.respond('edward', action);
    const outcome = action === 'accept' || action === 'mutual' ? 'open' : action;
    assert.deepEqual(events, [
      { kind: 'conn', what: 'knock', a: 'alice', b: 'edward', match: true },
      { kind: 'conn', what: outcome, a: 'alice', b: 'edward', ...(action === 'mutual' ? { mutual: true, match: true } : { by: 'edward' }) },
    ]);
  }
  assert.match(pulse, /"bcast", "conn", "deny", "open"\]\);/);
});

test('/ops/api/links counts people, cards, answers and connections; the page opens on the live log (11-06)', () => {
  const at = src.indexOf('async function opsLinks(env, node) {'), body = src.slice(at, src.indexOf('__name(opsLinks', at));
  assert.match(body, /drafts_waiting: Math\.max\(0, drafts - reviewed\)/);
  assert.match(body, /pairs_both_yes: bothYes/);
  assert.match(body, /if \(c\.what === "open" && c\.mutual\) conns\.mutual\+\+;/);
  // 11-06, the user: "优先展示实时日志" — the live log first
  // 11-06, the user: "建联组合这个tab在livehouse 页面里可以先拿掉" — only the live log, no tab bar
  assert.match(PULSE_PAGE, /<div class="tabs2" id="tabs" style="display:none"><button data-t="log" aria-pressed="true">实时日志<\/button><\/div>/);
  assert.doesNotMatch(PULSE_PAGE, /data-t="links"/);
  assert.match(PULSE_PAGE, /<div id="tab-links" hidden>/);
  assert.match(PULSE_PAGE, /tick\(\);tab\('log'\)\}/);
  assert.match(PULSE_PAGE, /\['两人组双方都同意',g\.pairs_both_yes\],\['认识请求',n\.knock\],\['接通',n\.open\],\['其中双方互相想认识',n\.mutual\]/);
});

// 11-06, the user: "主标题改成 live house feed，production 就不要了…建联和组合合一下…榜单先隐藏…把现在锁死、发不了卡片的数量放上去"
test('one 建联和组合 tab: numbers on top, the stuck cards by reason, the people folded, the groups below', () => {
  assert.match(PULSE_PAGE, /<title>Live house feed<\/title>/);
  assert.match(PULSE_PAGE, /<h1><span class="tt">Live house feed<\/span><span class="live" aria-hidden="true"><span class="dot"><\/span>LIVE<span class="eq">(<i><\/i>){5}<\/span><\/span><\/h1>/);
  // 11-06: two sizes up and an equalizer beating with the room
  assert.match(PULSE_PAGE, /h1\{font-size:34px;/);
  assert.doesNotMatch(PULSE_PAGE, /body\{font-size:18px\}/);
  assert.match(PULSE_PAGE, /setProperty\('--beat'/);
  assert.match(PULSE_PAGE, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(PULSE_PAGE, /id="env"|tab-groups|data-t="groups"/);
  const t = PULSE_PAGE.slice(PULSE_PAGE.indexOf('<div id="tab-links" hidden>'), PULSE_PAGE.indexOf('<div id="tab-log">'));
  const order = ['id="ltiles"', 'id="stiles"', '<details id="lpeople"', 'id="lrecent"', 'id="groups"', 'id="rooms"'].map((x) => t.indexOf(x));
  assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), order.join(','));
  assert.doesNotMatch(t, /<details id="lpeople"[^>]* open/);
  assert.match(PULSE_PAGE, /\['say','用户对话',\['msg'\]\],\['out','网络回复',\['out'\]\],\['tap','用户点击',\['tap','entry'\]\],\['net','网络延迟',\['tool','reply'\]\]/);
  assert.match(PULSE_PAGE, /if\(t==='links'\)\{links\(\);groups\(\);/);
  const at = src.indexOf('async function opsLinks(env, node) {'), body = src.slice(at, src.indexOf('__name(opsLinks', at));
  assert.match(body, /const STUCK = \["wait", "hold", "cap-total", "no-contact", "no-text"\]/);
  assert.match(body, /if \(stuckBy\[m\.status\] && !m\.answer\)/);
  for (const k of ['wait', 'hold', "'cap-total'", "'no-contact'", "'no-text'"]) assert.ok(PULSE_PAGE.includes(k + ":['"), k);
});

// 11-06, the user: the live log's numbers, and the page at relay.and.bot/livehouse behind the view token
test('the live log shows joined, messages, taps, bots, every matching try, cost a person, the two-sided rate and turns a person', async () => {
  const { pulseRead } = await import('../../relink-relay/live/pulse.js');
  for (const k of ['入网人数', '用户消息', '用户点击', 'Bot 节点', '匹配轮次', '人均 token 成本（对话）', '人均 token 成本（匹配）', '网页人均对话轮次', 'IM 人均对话轮次']) assert.ok(PULSE_PAGE.includes(`['${k}'`), k);
  assert.equal(typeof pulseRead, 'function');
  const src = (await import('node:fs')).readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /env\.MATCH_THINK === "off" \? null : true, "match"\)/);
});
