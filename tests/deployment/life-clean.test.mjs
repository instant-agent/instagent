import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { withLife, lifeOf } from "../../relink-relay/live/dir-store.js";
import { DIGEST_SYS } from "../../relink-relay/live/context/person-voice.js";

test("a life line replaced or taken out, the rest of the blurb kept", () => {
  const b = "Builds robots. — robot learning, RL — Life: Based in Sydney. No hobbies or pets in their material.";
  assert.equal(withLife(b, "Based in Sydney."), "Builds robots. — robot learning, RL — Life: Based in Sydney.");
  assert.equal(withLife(b, ""), "Builds robots. — robot learning, RL");
  assert.equal(lifeOf({ blurb: withLife(b, "") }), "");
  assert.equal(withLife("Only work.", "Runs marathons"), "Only work. — Life: Runs marathons");
});
test("life-clean is dry unless told to write, only ever shortens, and the extractor no longer writes what is missing", () => {
  const r = fs.readFileSync(new URL("../../relink-relay/live/admin-tools-http-routes.js", import.meta.url), "utf8");
  assert.match(r, /path: '\/admin\/life-clean'/);
  assert.match(r, /dry = b\.write !== true/);
  assert.match(r, /next !== now && next\.length < now\.length/);
  // the life field's rules are the profile prompt's own (context/person-voice.js)
  const pa = DIGEST_SYS;
  assert.match(pa, /Never write what is missing or not mentioned/);
  assert.match(pa, /Never guess from a name, an origin or an affiliation/);
  assert.match(r, /guesses drawn from a name, an origin or an affiliation/);
});
