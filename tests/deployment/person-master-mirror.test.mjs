import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pidForHandle, mirrorPerson } from "../../relink-relay/live/network/person-master.js";
import { pidOf } from "../../relink-relay/pool/person_master.mjs";

// a tiny D1 stand-in: enough SQL for the mirror (alias lookup, person/alias insert, item delete + upsert)
function fakeD1(tables) {
  const run = (sql, args) => {
    if (/^SELECT active FROM people_status/.test(sql)) return { first: (tables.active || []).includes(args[0]) ? { active: 1 } : null };
    if (/^DELETE FROM person_item WHERE pid = \?$/.test(sql)) { tables.pitem = tables.pitem.filter((r) => r.pid !== args[0]); return {}; }
    if (/^DELETE FROM person_alias WHERE kind = 'handle' AND value = \?$/.test(sql)) { tables.alias = tables.alias.filter((a) => !(a.kind === "handle" && a.value === args[0])); return {}; }
    if (/^UPDATE person SET handle = NULL/.test(sql)) { for (const p of tables.person) if (p.pid === args[0] && p.handle === args[1]) p.handle = null; return {}; }
    if (/^DELETE FROM person WHERE pid = \? AND NOT EXISTS/.test(sql)) { if (!tables.alias.some((a) => a.pid === args[0])) tables.person = tables.person.filter((p) => p.pid !== args[0]); return {}; }
    if (/^SELECT pid FROM person_alias/.test(sql)) { const r = tables.alias.find((a) => a.kind === "handle" && a.value === args[0]); return { first: r || null }; }
    if (/^SELECT id, dim, text/.test(sql)) return { all: tables.items.filter((r) => r.handle === args[0]) };
    if (/^INSERT INTO person \(/.test(sql)) { if (!tables.person.some((p) => p.pid === args[0])) tables.person.push({ pid: args[0], handle: args[1] }); return {}; }
    if (/^INSERT INTO person_alias/.test(sql)) { if (!tables.alias.some((a) => a.kind === "handle" && a.value === args[0])) tables.alias.push({ kind: "handle", value: args[0], pid: args[1] }); return {}; }
    if (/^DELETE FROM person_item/.test(sql)) { const keep = new Set(JSON.parse(args[1])); tables.pitem = tables.pitem.filter((r) => r.pid !== args[0] || keep.has(r.id)); return {}; }
    if (/^INSERT INTO person_item/.test(sql)) { const [id, pid, dim, text] = args; tables.pitem = tables.pitem.filter((r) => r.id !== id); tables.pitem.push({ id, pid, dim, text }); return {}; }
    throw new Error("unexpected sql " + sql);
  };
  const stmt = (sql) => ({ sql, args: [], bind(...a) { this.args = a; return this; }, async first() { return run(sql, this.args).first; }, async all() { return { results: run(sql, this.args).all }; }, async run() { return run(sql, this.args); } });
  return { prepare: stmt, async batch(list) { return list.map((s) => run(s.sql, s.args)); } };
}

test("the worker gives a new handle the same pid the build script would", async () => {
  assert.equal(await pidForHandle("simkai"), pidOf("handle:simkai"));
});

test("a write mirrors the person's items under their pid; an unknown handle gets a person and an alias", async () => {
  const t = { alias: [{ kind: "handle", value: "annlee-a500", pid: "pAAA" }], person: [], pitem: [{ id: "old", pid: "pAAA", dim: "skills", text: "gone" }],
    items: [{ id: "i1", handle: "annlee-a500", dim: "skills", text: "JAX" }, { id: "i2", handle: "simkai", dim: "taste", text: "hiking" }], active: ["annlee-a500", "simkai"] };
  const db = fakeD1(t), env = { PEOPLE_DB: db, PEOPLE_MASTER: db };
  assert.deepEqual(await mirrorPerson(env, "annlee-a500"), { pid: "pAAA", items: 1 });
  assert.deepEqual(t.pitem.map((r) => r.id).sort(), ["i1"]);
  const r = await mirrorPerson(env, "simkai");
  assert.equal(r.pid, pidOf("handle:simkai"));
  assert.ok(t.person.some((p) => p.handle === "simkai") && t.alias.some((a) => a.value === "simkai"));
});

test("a mirror that fails never fails the write, and nothing runs without the binding", async () => {
  const errs = [];
  const env = { PEOPLE_DB: { prepare() { throw new Error("boom"); } }, PEOPLE_MASTER: {} };
  assert.equal(await mirrorPerson(env, "x", { error: (...a) => errs.push(a) }), null);
  assert.equal(errs.length, 1);
  assert.equal(await mirrorPerson({ PEOPLE_DB: {} }, "x"), null);
});

test("a prebuilt bot nobody confirmed never enters the master, and a person who leaves is taken out", async () => {
  const t = { alias: [{ kind: "handle", value: "left-a7", pid: "pL" }, { kind: "author", value: "7", pid: "pL" }], person: [{ pid: "pL", handle: "left-a7" }],
    pitem: [{ id: "x", pid: "pL", dim: "skills", text: "old" }],
    items: [{ id: "p1", handle: "prebuilt-a9", dim: "skills", text: "CUDA" }, { id: "l1", handle: "left-a7", dim: "skills", text: "old" }], active: [] };
  const db = fakeD1(t), env = { PEOPLE_DB: db, PEOPLE_MASTER: db };
  assert.deepEqual(await mirrorPerson(env, "prebuilt-a9"), { pid: null, items: 0, dropped: true });
  assert.equal(t.person.length, 1);
  assert.ok(!t.alias.some((a) => a.value === "prebuilt-a9") && !t.pitem.some((r) => r.id === "p1"));
  assert.deepEqual(await mirrorPerson(env, "left-a7"), { pid: "pL", items: 0, dropped: true });
  // the public record stays; the handle, its items and the handle on the person row go
  assert.deepEqual(t.alias, [{ kind: "author", value: "7", pid: "pL" }]);
  assert.deepEqual(t.pitem, []);
  assert.deepEqual(t.person, [{ pid: "pL", handle: null }]);
});

test("bound on staging and production; the mirror follows both writes and every status change", () => {
  assert.match(readFileSync("relink-relay/live/wrangler.staging.toml", "utf8"), /binding = "PEOPLE_MASTER"\ndatabase_name = "people-master-staging"/);
  assert.match(readFileSync("relink-relay/live/wrangler.toml", "utf8"), /binding = "PEOPLE_MASTER"\ndatabase_name = "people-master"\ndatabase_id = "764651df-e4ee-4d5b-bde5-916d6d1da448"/);
  const src = readFileSync("relink-relay/live/network/people-index.js", "utf8");
  assert.equal((src.match(/await mirrorPerson\(env, h\)/g) || []).length, 3);
});
