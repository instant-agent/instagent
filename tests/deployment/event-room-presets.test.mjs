import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { presetsLast } from '../../relink-relay/live/event-room.js';

// 11-05, the user: "如果一个人优先能匹配到有 bot 的人，就暂时不要把他匹配给那些预制的、不是真正的 bot，除非他自己搜索"
const list = [{ handle: 'ann', owner: true }, { handle: 'bob', owner: true }, { handle: 'cat', owner: true }, { handle: 'spk', preset: true }, { handle: 'c_1' }];

test('the detailed round: no pair with a preset since 11-06; lastOnly keeps the rule of 11-05', () => {
  // 11-06, the user: "优先推荐…真的有报的。那些预置的主要是响应用户的查询，以及可以把留言留着回头推过去"
  assert.deepEqual([...presetsLast(new Set(['ann|bob', 'ann|spk', 'cat|spk']), list)].sort(), ['ann|bob']);
  assert.deepEqual([...presetsLast(new Set(['c_1|cat', 'cat|spk']), list)].sort(), ['c_1|cat']);
  assert.deepEqual([...presetsLast(new Set(['ann|bob', 'bob|cat']), list)].sort(), ['ann|bob', 'bob|cat']);
  // the earlier rule: a preset only for someone with no pair with a real bot
  assert.deepEqual([...presetsLast(new Set(['ann|bob', 'ann|spk', 'cat|spk']), list, { lastOnly: true })].sort(), ['ann|bob', 'cat|spk']);
});

test('a turn: presets left out of the candidates unless the person asked', () => {
  const src = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!asked\) cands\.set\(m\.handle, cs\.filter\(\(c\) => !c\.p\.preset\)\)/);
  assert.match(src, /e\.kind === "update" && e\.ask/);
  assert.match(src, /presetsLast\(fin, list\);\n\s+const allow = \(i, j\) => fin\.has\(key\(i, j\)\)/);
});

// 11-06: kay was added to two tables with organizer-made speaker bots at them after presets left the network's suggestions
test('no newcomer is added to a table with a preset at it, in the room or the job', () => {
  const room = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  const job = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
  assert.match(room, /const presetAt = \(t\) => t\.members\.some\(\(x\) => people\.get\(x\)\?\.preset\);/);
  assert.match(room, /p\.members\.length < EROOM\.GROUP_MAX && !presetAt\(p\)\);/);
  assert.match(job, /extendOpen\(props, opens\.filter\(\(g\) => !g\.members\.some\(\(h\) => presetOut\[h\]\)\), capOf, C\.GROUP_MAX\);/);
});
