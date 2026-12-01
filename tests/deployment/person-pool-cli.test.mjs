import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const root = path.resolve(import.meta.dirname, "../..");
const manifest = "dir:full:manifest";
const gen = "c0ffee00-0000-4000-8000-000000000001";
const chunk = `dir:full:chunk:${gen}:0`;
const current = [{ handle: "current", vec: [1, 0] }];
const old = [{ handle: "old", vec: [0, 1] }];
// vector ids by handle (find-pvec.js personVecId, 11-30); the backfill reads no person master
const vid = (h, side) => `h:${createHash("sha256").update(h).digest("hex").slice(0, 40)}:${side}`;

// Run the documented CLIs as child processes in a disposable checkout. Only the provider CLI is replaced.
function fixture(t, dirname = "repo") {
  const temp = realpathSync(mkdtempSync(path.join(tmpdir(), "person-pool-")));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const repo = path.join(temp, dirname);
  const pool = path.join(repo, "relink-relay/pool");
  mkdirSync(pool, { recursive: true });
  for (const file of ["person_vectors.mjs", "person_master.mjs"]) {
    copyFileSync(path.join(root, "relink-relay/pool", file), path.join(pool, file));
  }
  symlinkSync(path.join(root, "relink-relay/live"), path.join(repo, "relink-relay/live"), "dir");
  symlinkSync(path.join(root, "scripts"), path.join(repo, "scripts"), "dir");
  const provider = path.join(temp, "wrangler.mjs");
  writeFileSync(provider, `import fs from "node:fs";
const a = process.argv.slice(2), input = JSON.parse(process.env.FIXTURE);
fs.appendFileSync(process.env.CALLS, JSON.stringify(a) + "\\n");
if (a[0] === "kv") {
  if (a[2] === "list") console.log(JSON.stringify(a.includes("--remote") ? [{name:"gpid:current-a7"}] : []));
  else {
    const key = a[3], value = a.includes("--remote") ? input[key] : input.local;
    if (value === undefined || value === "denied") {
      const status = value === "denied" ? "403: Forbidden" : "404: Not Found";
      console.error("Failed to fetch https://api.example/values/" + encodeURIComponent(key) + " - " + status);
      process.exit(1);
    }
    console.log(JSON.stringify(value));
  }
} else if (a[0] === "d1") {
  const rows = ["current","old"].map(value => ({value, pid: "p-" + value}));
  console.log(JSON.stringify([{results: a.at(-1).includes("SELECT value, pid") ? rows : []}]));
} else if (a[0] !== "vectorize" || a[1] !== "upsert") process.exit(2);`);
  const calls = path.join(temp, "calls.jsonl");
  function run(tool, args, input = {}) {
    writeFileSync(calls, "");
    const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(pool, tool + ".mjs"), ...args], {
      cwd: temp, encoding: "utf8", env: { ...process.env, WRANGLER: provider, CALLS: calls, FIXTURE: JSON.stringify(input) },
    });
    return { status, stdout, stderr, calls: readFileSync(calls, "utf8").trim().split("\n").filter(Boolean).map(x => JSON.parse(x)) };
  }
  const output = file => readFileSync(path.join(pool, "person_master/staging", file), "utf8");
  return { run, output };
}

test("person CLIs execute from a path with spaces and Unicode, before any provider operation", t => {
  const { run } = fixture(t, "测试 repo");
  for (const [tool, cmd] of [["person_master", "fetch"], ["person_vectors", "backfill"]]) {
    const r = run(tool, [cmd, "--env", "invalid"]);
    assert.equal(r.status, 1, tool);
    assert.match(r.stderr, /--env staging\|prod/);
    assert.equal(r.calls.length, 0);
  }
});

test("master fetch reads directory and graph IDs from remote KV alongside D1", t => {
  const { run, output } = fixture(t);
  const r = run("person_master", ["fetch"], { dir: [{ handle: "current" }], local: [] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(output("in/dir.json")), [{ handle: "current" }]);
  assert.deepEqual(JSON.parse(output("in/gpids.json")), [{ handle: "current-a7", author_id: "7" }]);
});

test("vector backfill upserts the current published generation even when an older whole directory exists", t => {
  const { run, output } = fixture(t);
  const kv = {
    [manifest]: { version: 1, current: { id: gen, parts: 1, rows: 1 }, previous: null },
    [chunk]: current, "dir:full": old, local: old,
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = run("person_vectors", ["backfill"], kv);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.calls.filter(a => a[0] === "vectorize").length, 1);
    assert.equal(r.calls.filter(a => a[0] === "d1").length, 0);
    assert.deepEqual(JSON.parse(output("vectors/v0.ndjson")), {
      id: vid("current", "work"), namespace: "work", values: [1, 0], metadata: { handle: "current" },
    });
  }
});

test("a v2 backfill follows reused chunk keys from the manifest", t => {
  const { run, output } = fixture(t, "测试 repo");
  const next = "c0ffee00-0000-4000-8000-000000000002";
  const newChunk = `dir:full:chunk:${next}:0`;
  const chunks = [[chunk, "old"], [newChunk, "current"]].map(([key, handle]) => ({
    key, rows: 1, first: handle, last: handle, hash: "a".repeat(64),
  }));
  const kv = {
    [manifest]: { version: 2, current: { id: next, parts: 2, rows: 2, chunks }, previous: null },
    [chunk]: old, [newChunk]: current,
  };
  const r = run("person_vectors", ["backfill"], kv);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(output("vectors/v0.ndjson").split("\n").map(line => JSON.parse(line).id), [vid("old", "work"), vid("current", "work")]);
});

test("legacy directory works on a manifest miss; incomplete or unreadable snapshots stop before upload", t => {
  const { run } = fixture(t);
  for (const legacy of [current, { people: current }, { rows: current }]) {
    const dry = run("person_vectors", ["backfill", "--dry"], { "dir:full": legacy, local: [] });
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /directory 1, vectors 1/);
    assert.equal(dry.calls.some(a => a[0] === "vectorize"), false);
  }
  for (const kv of [
    {},
    { [manifest]: "denied", "dir:full": old },
    { "dir:full": { invalid: true } },
    { [manifest]: { version: 1, current: { id: gen, parts: 1, rows: 1 }, previous: null }, "dir:full": old },
  ]) {
    const r = run("person_vectors", ["backfill"], { ...kv, local: old });
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.calls.every(a => a[0] === "kv"));
  }
});

test("a mistyped vector command or dry-run option cannot start a write", t => {
  const { run } = fixture(t);
  for (const args of [[], ["backfil"], ["backfill", "--drry"]]) {
    const r = run("person_vectors", args, { "dir:full": current, local: current });
    assert.equal(r.status, 1);
    assert.equal(r.calls.length, 0);
  }
});
