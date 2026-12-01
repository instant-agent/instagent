// The rename map at directory size (11-27): ~4,600 directory bots shown by their short form. The out and in rewrites
// stay exact and fast with that many names (the old one-alternation pattern took 88 s to build).
import test from "node:test";
import assert from "node:assert/strict";
import { handlesSet, showText, resolveText, resolveHandle, showDeep } from "../../relink-relay/live/handles.js";

const shown = {}, byShown = {};
for (let i = 0; i < 5000; i++) { const id = `person${i}x-a${100000 + i}`; shown[id] = `person${i}x`; byShown[`person${i}x`] = id; }
shown["jiangnanye-a555825"] = "jiangnanye"; byShown.jiangnanye = "jiangnanye-a555825";

test("a map of 5,000 names builds and rewrites in milliseconds", () => {
  handlesSet({ shown, byShown });
  const t0 = performance.now();
  assert.equal(showText("hi @jiangnanye-a555825"), "hi @jiangnanye");
  const text = "想认识 @person42x 和 @jiangnanye。 ".repeat(50);
  for (let i = 0; i < 100; i++) resolveText(text);
  assert.ok(performance.now() - t0 < 2000, "rewrites stay fast");
});

test("each of the four places is rewritten, both ways, and only exact names", () => {
  handlesSet({ shown, byShown });
  assert.equal(showText('@jiangnanye-a555825 jiangnanye-a555825.and.bot /a/jiangnanye-a555825 {"handle":"jiangnanye-a555825"}'), '@jiangnanye jiangnanye.and.bot /a/jiangnanye {"handle":"jiangnanye"}');
  assert.equal(resolveText("@JiangnanYe /a2a/jiangnanye jiangnanye.and.bot"), "@jiangnanye-a555825 /a2a/jiangnanye-a555825 jiangnanye-a555825.and.bot");
  assert.equal(resolveText("@jiangnanyex @jiangnanye-x mail@jiangnanye x.jiangnanye.and.bot"), "@jiangnanyex @jiangnanye-x mail@jiangnanye x.jiangnanye.and.bot");
  assert.equal(resolveHandle("@jiangnanye"), "jiangnanye-a555825");
  assert.deepEqual(showDeep({ people: [{ handle: "jiangnanye-a555825" }] }), { people: [{ handle: "jiangnanye" }] });
  handlesSet(null);
  assert.equal(showText("@jiangnanye-a555825"), "@jiangnanye-a555825");
});

import { shownCommitMany } from "../../relink-relay/live/handles.js";
test("many renames are checked one by one and written once", async () => {
  const store = new Map(), kvw = [];
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); } };
  const kv = { get: async () => null, put: async (k, v) => { kvw.push(k); } };
  const r = await shownCommitMany(storage, kv, [{ id: "ann-a1", to: "ann" }, { id: "bob-a2", to: "bob" }, { id: "cy-a3", to: "ann" }, { id: "ann-a1", to: "ann" }]);
  assert.deepEqual(r.done.map((x) => x.to), ["ann", "bob"]);
  assert.deepEqual(r.refused, [{ id: "cy-a3", to: "ann", error: "handle_taken" }]);
  assert.equal(kvw.length, 1);
  assert.equal(store.get("handles").byShown.bob, "bob-a2");
});
