import test from "node:test";
import assert from "node:assert/strict";
import { buildMaster, pidOf, upserts, SCHEMA } from "../../relink-relay/pool/person_master.mjs";

const base = () => ({
  authors: [{ id: "500", name: "Ann Lee", institution: "MIT", n_papers: 3 }, { id: "501", name: "Ann Lee", institution: "MIT" }, { id: "900", name: "Bo Wu" }],
  possibleSame: [{ a: "500", b: "501" }],
  invitees: [{ invitee_id: "p500", author_ids: '["500"]', jobseeker_id: "aaaabbbbcccc", name: "Ann Lee", institution: "MIT CSAIL" }],
  jobseekers: [{ id: "aaaabbbbcccc", name: "Ann Lee", cv_id: "cv1", author_id: "500" }],
  cvs: [{ cv_id: "cv1", jobseeker_id: "aaaabbbbcccc", current_role: "PhD student" }],
  attendees: [{ id: "att:aaaabbbbcccc", name: "Ann Lee" }, { id: "att:0000dddd1111", name: "Cy Ho", institution: "HKU" }],
  dir: [{ handle: "annlee-a500", name: "Ann Lee", affiliation: "MIT", city: "Atlanta" }, { handle: "cyho-tdddd1111", name: "Cy Ho" }, { handle: "simkai", name: "Kai (sim)" }],
  items: [{ id: "i1", handle: "AnnLee-a500", dim: "skills", text: "JAX" }, { id: "i2", handle: "simkai", dim: "taste", text: "hiking" }, { id: "i3", handle: "nobody", dim: "skills", text: "x" }],
});

test("one person per decided link; same-name author records stay apart", () => {
  const { persons, aliases, items, report } = buildMaster(base());
  const ann = persons.find((p) => p.handle === "annlee-a500");
  assert.ok(ann && ann.kinds.includes("author") && ann.kinds.includes("jobseeker") && ann.kinds.includes("cv") && ann.kinds.includes("invitee") && ann.kinds.includes("attendee"));
  // the bot's own row wins; the CV fills what the bot does not say
  assert.equal(ann.city, "Atlanta"); assert.equal(ann.institution, "MIT"); assert.equal(ann.role, "PhD student"); assert.equal(ann.n_papers, 3);
  const pid501 = aliases.find((a) => a.kind === "author" && a.value === "501").pid;
  assert.notEqual(pid501, ann.pid);
  assert.equal(report.possible_same, 1);
  // a -t<8> handle names its attendee record; a plain handle is its own person
  const cy = persons.find((p) => p.handle === "cyho-tdddd1111");
  assert.ok(cy.kinds.includes("attendee")); assert.equal(cy.institution, "HKU");
  assert.equal(persons.find((p) => p.handle === "simkai").kinds, "handle");
  // items keep their ids (= vector ids) and move to the pid; handles are matched case-insensitively
  assert.equal(items.find((i) => i.id === "i1").pid, ann.pid);
  assert.equal(items.length, 3);
});

test("two handles are never joined into one person", () => {
  const d = base();
  d.dir.push({ handle: "annlee", name: "Ann Lee" });
  d.invitees[0].handle = "annlee";
  const { persons, report } = buildMaster(d);
  assert.ok(persons.find((p) => p.handle === "annlee") && persons.find((p) => p.handle === "annlee-a500"));
  assert.ok(report.links_refused_two_handles.length >= 1);
});

test("a pid once given stays with its records; a new person's pid comes from its strongest anchor", () => {
  const first = buildMaster(base());
  const ann = first.persons.find((p) => p.handle === "annlee-a500");
  const again = buildMaster({ ...base(), prev: first.aliases });
  assert.equal(again.persons.find((p) => p.handle === "annlee-a500").pid, ann.pid);
  assert.equal(again.report.new_pids, 0);
  assert.equal(first.persons.find((p) => p.kinds === "author" && p.name === "Bo Wu").pid, pidOf("author:900"));
});

test("no contact value is stored, and loads are plain upserts", () => {
  assert.ok(!SCHEMA.join(" ").match(/email|phone|e164/i));
  const s = upserts("person", ["pid", "name"], [{ pid: "p1", name: "O'Neil" }], "pid");
  assert.equal(s.length, 1);
  assert.match(s[0], /'O''Neil'/);
  assert.match(s[0], /ON CONFLICT \(pid\) DO UPDATE SET name = excluded\.name/);
});

test("only confirmed handles enter the master: an unconfirmed bot brings no handle, row or items", () => {
  const { persons, aliases, items, report } = buildMaster({
    authors: [{ id: "9", name: "Pre Built" }, { id: "7", name: "Con Firmed" }],
    dir: [{ handle: "prebuilt-a9", name: "Pre Built" }, { handle: "confirmed-a7", name: "Con Firmed" }],
    items: [{ id: "p1", handle: "prebuilt-a9", dim: "skills", text: "CUDA" }, { id: "c1", handle: "confirmed-a7", dim: "skills", text: "JAX" }],
    active: ["confirmed-a7"] });
  assert.equal(report.unconfirmed_handles, 1);
  assert.deepEqual(items.map((i) => i.id), ["c1"]);
  assert.ok(!aliases.some((a) => a.value === "prebuilt-a9"));
  assert.equal(persons.find((p) => p.handle === "confirmed-a7")?.kinds, "author,handle");
  // the public author record of the unconfirmed bot stays, with nothing from the bot
  assert.deepEqual(persons.filter((p) => p.kinds === "author").map((p) => p.name), ["Pre Built"]);
});
