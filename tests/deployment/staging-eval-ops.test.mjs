// staging-eval ops (11-30): teammates get sim sign-in links and one-question asks from the workflow without a key.
// The script must refuse real people and the owner for links, and the workflow must pass inputs through env, not
// straight into the shell line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const run = (...a) => spawnSync(process.execPath, ["tests/staging-eval/ops.mjs", ...a], { encoding: "utf8", env: { PATH: process.env.PATH, NR_INVITE_KEY: "k" } });

test("invite: a named sim gets a staging /t/ link and never the key", () => {
  const r = run("invite", "simkai");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /https:\/\/simkai\.neu\.rip\/t\/hsimkai\.[\w-]{16}\b/);
  assert.doesNotMatch(r.stdout, /\/i\//);
});

test("invite: real people, qa-sims and the owner are refused", () => {
  for (const h of ["somebody", "qa-sim-0001", "yipeng"]) {
    const r = run("invite", h);
    assert.equal(r.status, 1, h);
    assert.doesNotMatch(r.stdout, /neu\.rip\/t\//, h);
  }
});

test("ask: the owner is never played; empty questions are refused", () => {
  assert.equal(run("ask", "yipeng", "hi").status, 1);
  assert.equal(run("ask", "simkai").status, 1);
});

test("workflow: invite/ask inputs reach the script through env", () => {
  const y = readFileSync(".github/workflows/staging-eval.yml", "utf8");
  assert.match(y, /options: \[run, create-sims, invite, ask\]/);
  assert.match(y, /Q: \$\{\{ inputs\.question \}\}/);
  assert.doesNotMatch(y, /ops\.mjs[^\n]*\$\{\{/);
});
