import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { personVectors } from "../../relink-relay/pool/person_vectors.mjs";
import { personVecId } from "../../relink-relay/live/network/find-pvec.js";
import { vecPack, lifeKey } from "../../relink-relay/live/dir-store.js";

// 11-30: keyed by the directory handle, not the person master's pid (the master holds a prebuilt bot only once its person
// confirms); every directory row with a vector is written
test("each directory row's vectors become h:<sha256>:work / :life with the handle as metadata, unpacked as the relay unpacks them", async () => {
  const w = Array.from({ length: 8 }, (_, i) => (i - 3) / 10), l = Array.from({ length: 8 }, (_, i) => i / 10);
  const pw = vecPack(w), pl = vecPack(l), blurb = "Builds agents. Life: climbing";
  const dir = [{ handle: "ann", blurb, v8: pw.v8, vs: pw.vs, l8: pl.v8, ls: pl.vs, lk: lifeKey("climbing") }, { handle: "unconfirmed-prebuilt-a123", blurb: "x", v8: pw.v8, vs: pw.vs }, { handle: "novec" }];
  const { records, without } = await personVectors(dir);
  const sha = (h) => createHash("sha256").update(h).digest("hex").slice(0, 40);
  assert.deepEqual(records.map((r) => [r.id, r.namespace, r.metadata.handle]), [[`h:${sha("ann")}:work`, "work", "ann"], [`h:${sha("ann")}:life`, "life", "ann"], [`h:${sha("unconfirmed-prebuilt-a123")}:work`, "work", "unconfirmed-prebuilt-a123"]]);
  assert.ok(Math.abs(records[0].values[0] - w[0]) < 0.01);
  assert.deepEqual(without, ["novec"]);
  assert.equal(await personVecId("ann", "work"), records[0].id);
  // within Vectorize's 64-byte id limit whatever the handle
  assert.equal((await personVecId("x".repeat(64), "work")).length, 47);
});

test("the backfill no longer reads the person master", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../../relink-relay/pool/person_vectors.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /person_alias|MASTER_DB/);
});
