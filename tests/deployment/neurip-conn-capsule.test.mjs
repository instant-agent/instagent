// 11-29, the user: "neu 不需要出匹配卡片。连接好了就是一个胶囊推送和文字推送，at就可以开聊"
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connOpenSay } from "../../relink-relay/live/network/connection.js";
const page = readFileSync(new URL("../../relink-onepager/neurips-site/site/index.html", import.meta.url), "utf8");
const idx = readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
const like = eval(page.match(/var CONNLIKE = (\/[^\n]*\/);/)[1]);
test("the relay's connected lines are the ones that get the capsule", () => {
  for (const zh of [true, false]) { assert.ok(like.test(connOpenSay("simmira", "Mira", "", zh))); assert.ok(like.test(connOpenSay("simmira", "Mira", "hi there", zh))); }
  assert.ok(!like.test("Here are four people who could fit."));
});
test("a pair either of whom is on neu.rip (the default event) gets no picture; another event's only for a pair it alone holds", () => {
  assert.match(idx, /const id = !ns\.members\[NODE_DEFAULT\] \|\| hs\.some\(\(h\) => ns\.members\[NODE_DEFAULT\]\.has\(h\)\) \? NODE_DEFAULT :/);
});
