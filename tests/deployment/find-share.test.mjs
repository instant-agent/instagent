// Each part of a many-part ask gets its own share of the list (FIND_SHARE, 11-27, Yusen's walk): a part close to few
// people is not drowned by a part close to many. Off unless "on", or "sims" for a test account; prod has no FIND_SHARE.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const { byParts, shareOn } = await import("../../relink-relay/live/network/discovery.js");

const v = (x, y) => [x, y];
const people = [
  ...Array.from({ length: 100 }, (_, i) => ({ handle: `ctx${i}`, vec: v(1, 0.01 * i) })),
  { handle: "fde1", vec: v(0.1, 1) }, { handle: "fde2", vec: v(0.15, 1) },
];
test("the smaller part still reaches the top of the list", () => {
  const out = byParts(people, [v(1, 0.3), v(0, 1)], () => 0).map((x) => x.e.handle);
  assert.ok(out.indexOf("fde1") < 4 && out.indexOf("fde2") < 4);
  assert.equal(new Set(out).size, people.length);
});
test("one query keeps the plain order", () => {
  const out = byParts(people, [v(1, 0)], () => 0).map((x) => x.e.handle);
  assert.equal(out[0], "ctx0");
});
test("the flag: sims only for test accounts, prod unset", () => {
  const env = { FIND_SHARE: "sims", QUIET_PREFIX: "qa-sim-" };
  assert.equal(shareOn(env, "qa-sim-yusen"), true);
  assert.equal(shareOn(env, "yusen"), false);
  assert.equal(shareOn({ FIND_SHARE: "on" }, "anyone"), true);
  assert.equal(shareOn({}, "qa-sim-x"), false);
  // retired under the find stack (11-27), which splits the parts itself: set nowhere
  for (const f of ["wrangler.staging.toml", "wrangler.toml"]) assert.doesNotMatch(fs.readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), "utf8"), /^FIND_SHARE\s*=/m);
});
