// Open gatherings suggested to the people they fit (11-27, Summon): pulled by the person's page, never pushed; never to
// the owner, members, the invited, those the owner said no to, before match_after, or across the quiet line.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rankGathers, gatherCard, gatherSuggestOn } from "../../relink-relay/live/network/gather-suggest.js";

const env = { QUIET_PREFIX: "qa-sim-" }, now = 1e12;
const g = (o) => ({ id: "g1", title: "agent memory dinner", owner: "qa-sim-a", members: ["qa-sim-a"], invited: [], skipped: [], match_after: now - 1, open: 3, ...o });
const me = { handle: "qa-sim-me", vec: [1, 0] }, vec = () => [1, 0.1];
test("fits, and none of the people it must never reach", () => {
  assert.equal(rankGathers(env, [g()], me, vec, now).length, 1);
  for (const o of [{ owner: "qa-sim-me" }, { members: ["qa-sim-a", "qa-sim-me"] }, { invited: ["qa-sim-me"] }, { skipped: ["qa-sim-me"] }, { match_after: now + 1 }, { owner: "realperson" }, { open: 0 }])
    assert.equal(rankGathers(env, [g(o)], me, vec, now).length, 0, JSON.stringify(o));
  assert.equal(rankGathers(env, [g()], me, () => [0, 1], now).length, 0, "too far from their work");
});
test("the viewer sees what and how many, never who; flag on on both", () => {
  const c = gatherCard({ g: g({ members: ["qa-sim-a", "qa-sim-b"] }), fit: 0.8 });
  assert.equal(c.n, 2); assert.equal(c.owner, undefined); assert.equal(c.members, undefined);
  assert.equal(gatherSuggestOn({ GATHER_SUGGEST: "sims", QUIET_PREFIX: "qa-sim-" }, "realperson"), false);
  // on for everyone with Summon (11-27, the user: "开")
  for (const f of ["wrangler.staging.toml", "wrangler.toml"]) assert.match(fs.readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), "utf8"), /^GATHER_SUGGEST = "on"$/m);
});

import { rankGathersByStack, gatherStackOn } from "../../relink-relay/live/network/gather-suggest.js";
test("by the stack: the viewer's place in the gathering's own people, the same never-rules", () => {
  const cand = () => ["qa-sim-x", "qa-sim-me"];
  const r = rankGathersByStack(env, [g()], "qa-sim-me", cand, now);
  assert.equal(r.length, 1); assert.ok(r[0].fit > 0.9);
  assert.equal(rankGathersByStack(env, [g({ skipped: ["qa-sim-me"] })], "qa-sim-me", cand, now).length, 0);
  assert.equal(rankGathersByStack(env, [g()], "qa-sim-me", () => ["qa-sim-x"], now).length, 0, "not among its people");
  assert.equal(gatherStackOn({ GATHER_STACK: "sims", QUIET_PREFIX: "qa-sim-" }, "realperson"), false);
  // on for everyone since 11-27 (the user: "全量")
  for (const f of ["wrangler.staging.toml", "wrangler.toml"]) assert.match(fs.readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), "utf8"), /^GATHER_STACK = "on"$/m);
});
