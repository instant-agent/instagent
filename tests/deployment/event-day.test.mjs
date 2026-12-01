import './log-test-context.mjs';
// 11-06, the user: "现在已经是第二天了，免得模型搞错时间"; "昨天的展区今天都还有": what the conversation model reads says
// which day of the event it is and that the Expo stays through both days
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
// the relay's line (the event's own clock, network/event-clock.js, 11-29), run as the bundle runs it
const { NODE_PLUGINS, nodeConf } = await import("../../relink-relay/live/node-config.js");
const { eventDayLine: eventDayLineOf } = await import("../../relink-relay/live/network/event-clock.js");
const body = src.slice(src.indexOf("// on the event's own clock (network/event-clock.js)"), src.indexOf("// what is on now and next in each room"));
const eventDayLine = new Function("nodeConf", "NODE_PLUGINS", "eventDayLineOf", body + "\nreturn eventDayLine;")(nodeConf, NODE_PLUGINS, eventDayLineOf);
const talks = [{ start: "2026-11-05T01:00:00Z" }, { start: "2026-11-06T02:00:00Z" }];

test("day two says so, names yesterday, and keeps the Expo", () => {
  const l = eventDayLine(talks, "aie-shanghai-2026", Date.parse("2026-11-06T02:20:00Z"));
  assert.match(l, /^NOW: Fri 11\/6 10:20, Shanghai time/);
  assert.match(l, /Today is DAY TWO of 2 \(11\/5 and 11\/6\), the last day; yesterday, 11\/5, was day one/);
  assert.match(l, /whatever was at the Expo yesterday is still there today/);
});
test("day one, before and after", () => {
  assert.match(eventDayLine(talks, "aie-shanghai-2026", Date.parse("2026-11-05T02:00:00Z")), /DAY ONE of 2/);
  assert.doesNotMatch(eventDayLine(talks, "aie-shanghai-2026", Date.parse("2026-11-05T02:00:00Z")), /yesterday/);
  assert.match(eventDayLine(talks, "x", Date.parse("2026-11-04T02:00:00Z")), /has not started: day one is 11\/5/);
  assert.match(eventDayLine(talks, "x", Date.parse("2026-11-07T02:00:00Z")), /is over: it ran 11\/5 and 11\/6/);
});
test("the harness STATE and the agenda both carry it", () => {
  assert.match(src, /lines\.push\(sdays \? simDayLine\(sdays, vnow, net\) : eventDayLine\(await env\.RL\.get\(`talks:\$\{node\}`, "json"\)/);
  assert.match(src, /return \[\n    eventDayLine\(talks, node, now\),/);
  assert.match(src, /Expo 展区（两天都在，所有展位第二天照常）/);
});
