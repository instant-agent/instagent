import test from "node:test";
import assert from "node:assert/strict";
import { pageTurn, rosterText, keepMaterial, nextPage } from "../../relink-relay/live/instant/find-page.js";

// A people search in a chat app (11-30, B11/B12): the person had bound on the web, so their iMessage contact is a web-
// one. Their search came without the numbered names (left out on the NeurIPS page only) and "再来几个" began at 9.
const person = (i) => ({ handle: `fic${i}`, name: `Fictional ${i}`, affiliation: `Lab ${i}`, why: `why ${i}`, pitch: `long answer ${i}`, evidence: Array.from({ length: 9 }, (_, k) => `[p${k}] ${"x".repeat(400)}`) });

test("a chat turn of a web contact is not the web page; the page is a web contact outside a chat app", () => {
  assert.equal(pageTurn("web-lfictional01", "loop"), false);
  assert.equal(pageTurn("web-lfictional01", "feishu"), false);
  assert.equal(pageTurn("web-lfictional01", ""), true);
  assert.equal(pageTurn("web-lfictional01", undefined), true);
  assert.equal(pageTurn("imsg-fictional", undefined), false);
});

test("the numbered names: in a chat app with the swipe line, on the page without; a next page counts on", () => {
  const ms = [person(1), person(2)], label = (m) => m.name;
  assert.equal(rosterText(ms, ["PhD", ""], label, { zh: true, swipe: !pageTurn("web-lfictional01", "loop") }), "1. Fictional 1（PhD）\n2. Fictional 2\n\n下面是他们各自的介绍（左右滑）");
  assert.equal(rosterText(ms, ["", ""], label, { zh: false, swipe: false }), "1. Fictional 1\n2. Fictional 2");
  assert.equal(rosterText([person(9), person(10)], ["", "Prof"], label, { zh: false, from: 8, swipe: true }), "9. Fictional 9\n10. Fictional 10 (Prof)\n\nTheir own intros below (swipe)");
});

test("ten found, eight on the first page: the next page has the ninth and tenth with what their cards are made from", () => {
  const all = Array.from({ length: 10 }, (_, i) => person(i + 1));
  const finder = {
    query: "multimodal agents", shown: all.slice(0, 8).map((m) => m.handle),
    rest: all.slice(8).map((m, i) => `${9 + i}. ${m.name}\n${m.why}`), restHandles: all.slice(8).map((m) => m.handle),
    restMaterial: keepMaterial(all.slice(8)),
  };
  // what rides in the route is small: no bot answer, at most six pieces of evidence of 300 characters
  assert.ok(finder.restMaterial.every((m) => m.pitch === "" && m.evidence.length === 6 && m.evidence.every((x) => x.length <= 300)));
  const p = nextPage(finder, 8);
  assert.deepEqual(p.handles, ["fic9", "fic10"]);
  assert.deepEqual(p.material.map((m) => m.handle), ["fic9", "fic10"]);
  assert.equal(p.material[0].why, "why 9");
  assert.match(p.lines[0], /^9\. Fictional 9/);
  assert.deepEqual([p.rest, p.restHandles, p.restMaterial], [[], [], []]);
});

test("a long list pages on in order, each page keeping the material of the rest", () => {
  const all = Array.from({ length: 20 }, (_, i) => person(i + 1));
  const first = { rest: all.slice(8).map((m) => m.name), restHandles: all.slice(8).map((m) => m.handle), restMaterial: keepMaterial(all.slice(8)) };
  const p2 = nextPage(first, 8);
  assert.deepEqual(p2.handles, all.slice(8, 16).map((m) => m.handle));
  const p3 = nextPage({ rest: p2.rest, restHandles: p2.restHandles, restMaterial: p2.restMaterial }, 8);
  assert.deepEqual(p3.material.map((m) => m.handle), ["fic17", "fic18", "fic19", "fic20"]);
});

test("a route saved before the material was kept (or missing someone's) gives the page as words", () => {
  const old = { rest: ["9. A", "10. B"], restHandles: ["fic9", "fic10"] };
  assert.deepEqual(nextPage(old, 8).material, []);
  assert.deepEqual(nextPage({ ...old, restMaterial: keepMaterial([person(9)]) }, 8).material, []);
  assert.deepEqual(nextPage(old, 8).lines, ["9. A", "10. B"]);
  assert.deepEqual(keepMaterial(null), []);
});

test("the route keeps two pages of material at most; a third page goes as words", () => {
  const all = Array.from({ length: 30 }, (_, i) => person(i + 9));
  const kept = keepMaterial(all);
  assert.equal(kept.length, 16);
  assert.ok(JSON.stringify(kept).length < 40000, `small enough for the route (${JSON.stringify(kept).length})`);
  const finder = { rest: all.map((m) => m.name), restHandles: all.map((m) => m.handle), restMaterial: kept };
  const p2 = nextPage(finder, 8), p3 = nextPage(p2, 8), p4 = nextPage(p3, 8);
  assert.equal(p2.material.length, 8);
  assert.equal(p3.material.length, 8);
  assert.deepEqual(p4.material, []);
  assert.equal(p4.lines.length, 8);
});
