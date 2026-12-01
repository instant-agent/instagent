// neu.rip Mode, 11-29 (the user: "这两个补上服务端完整"): Tone changes how a person's agent speaks; Hide from my institution is the
// network's own-organisation setting that search, matching, gatherings and invites already honour.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const idx = readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
const agent = readFileSync(new URL("../../relink-relay/live/context/person-agent.js", import.meta.url), "utf8");
import { sameOrg } from "../../relink-relay/live/network/own-org.js";

test("hide_co written on /self turns the own-organisation setting on or off", () => {
  assert.match(idx, /if \("hide_co" in patch\) await setNoOrg\(env, h, patch\.hide_co === true, "neu\.rip: hide from my institution"\);/);
});
test("the switch reads the network's setting, and an older hide_co is carried over once", () => {
  assert.match(idx, /if \(prefs\.hide_co === true && !noOrgOn\) await setNoOrg\(env, h, true/);
  assert.match(idx, /hide_co: prefs\.hide_co === true \|\| noOrgOn/);
});
test("same organisation as search reads it", () => {
  assert.ok(sameOrg("Alibaba Group", "Alibaba Group · Qwen"));
  assert.ok(sameOrg("Google", "Google DeepMind"));
  assert.ok(!sameOrg("University of Illinois", "University of Oxford"));
});
test("Tone: picked on neu.rip goes to tone:<h>; the agent reads only that, the review page's default never turns bots into introducers", () => {
  assert.match(idx, /if \("mode" in patch\) await env\.RL\.put\(`tone:\$\{h\}`, patch\.mode === "intro" \? "intro" : "like"\);/);
  assert.match(agent, /await this\.env\.RL\.get\(`tone:\$\{p0\.handle\}`\)/);
  assert.ok(!/prefs:\$\{p0\.handle\}/.test(agent));
});
test("Introduce me: third person, the agent never speaks as them; Speak as me unchanged; the cache follows the tone", () => {
  assert.match(agent, /const text = tone === "intro" \? \[/);
  assert.match(agent, /You speak about \$\{first\} in the third person/);
  assert.match(agent, /You are \$\{p\.name\}'s own bot in this network: you answer as \$\{first\}, in the first person/);
  assert.match(agent, /\(cached\.tone \|\| "like"\) === tone/);
  assert.match(agent, /const out = \{ v: 5, tone, text/);
});

import { digestCadence, digestDue } from "../../relink-relay/live/digest.js";
test("When I ask (等我问): accepted, and nothing goes by itself; beside other conditions those still send", () => {
  assert.deepEqual(digestCadence({ notify: "digest", when: ["ask"] }), { when: ["ask"] });
  const items = Array.from({ length: 9 }, (_, i) => ({ at: 0 }));
  assert.equal(digestDue(items, ["ask"], 10 * 36e5), null);
  assert.notEqual(digestDue(items, ["ask", "count"], 10 * 36e5), null);
  assert.match(idx, /when: \["hour", "count", "breaks", "ask"\] \};/);
});
