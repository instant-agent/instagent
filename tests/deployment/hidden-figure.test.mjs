import test from "node:test";
import assert from "node:assert/strict";
import { identityOf, seesFull, refFor, refOpen, isRef, figure, figureLine, instShown } from "../../relink-relay/live/network/hidden-figure.js";

const env = { HF_KEY: "test-key", HIDDEN_FIGURES: "on" };

test("identity: own field over the node's; default open", () => {
  assert.equal(identityOf({}, { identity: "hidden" }), "hidden");
  assert.equal(identityOf({ identity: "open" }, { identity: "hidden" }), "open");
  assert.equal(identityOf({ identity: "hidden" }, {}), "hidden");
  assert.equal(identityOf({}, {}), "open");
});

test("seen in full only when open, self, or connected", () => {
  const st = new Map([["bob", "connected"], ["cat", "waiting"]]);
  assert.equal(seesFull("amy", "bob", "hidden", st), true);
  assert.equal(seesFull("amy", "cat", "hidden", st), false);
  assert.equal(seesFull("amy", "dan", "hidden", st), false);
  assert.equal(seesFull("amy", "amy", "hidden", st), true);
  assert.equal(seesFull("amy", "dan", "open", st), true);
});

test("a ref opens only for the viewer it was made for, and is stable", async () => {
  const r = await refFor(env, "amy", "qiaojin-a387250");
  assert.ok(isRef(r));
  assert.ok(!r.includes("qiaojin"));
  assert.equal(r, await refFor(env, "Amy", "qiaojin-a387250"));
  assert.notEqual(r, await refFor(env, "bob", "qiaojin-a387250"));
  assert.equal(await refOpen(env, "amy", r), "qiaojin-a387250");
  assert.equal(await refOpen(env, "bob", r), null);
  assert.equal(await refOpen(env, "amy", "hf.xxxxxxxxxxxxxxxxxxxxxxxx"), null);
});

test("a figure carries no name, handle or institution of a small place", async () => {
  const f = await figure(env, "amy", { handle: "qiaojin-a387250", name: "Qiao Jin", aff: "Tiny Lab Inc", pool: 1, role_en: "Researcher · medical AI", role_zh: "研究员 · 医学AI", why_en: "medical agents", why_zh: "医学智能体", tags: [{ en: "Medical AI", zh: "医学AI" }, { en: "NLP", zh: "NLP" }, { en: "x", zh: "x" }], city: "Atlanta" });
  const s = JSON.stringify(f);
  assert.ok(!/qiao|jin|tiny/i.test(s), s);
  assert.equal(f.inst.en, "a company");
  assert.equal(f.tags.length, 2);
  assert.ok(!/qiao|tiny/i.test(figureLine(f)));
  assert.deepEqual(instShown("Stanford University", 40), { en: "Stanford University", zh: "Stanford University" });
  assert.deepEqual(instShown("Newcastle University", 2), { en: "a university", zh: "一所大学" });
});

import { masker, hiddenIn } from "../../relink-relay/live/network/hidden-figure.js";

test("lines already written say the ref and the role in place of the @handle and the name, whole words only", () => {
  const m = masker([{ h: "qiaojin-a387250", ref: "hf.AAAA", name: "Qiao Jin", label: "Researcher · medical AI" }]);
  assert.equal(m("Qiao Jin (@qiaojin-a387250 · NIH) wants to meet you"), "Researcher · medical AI (hf.AAAA · NIH) wants to meet you");
  assert.equal(m("Qiao Jinx and qiaojin-a387250x stay"), "Qiao Jinx and qiaojin-a387250x stay");
  assert.deepEqual(m({ people: [{ text: "@qiaojin-a387250" }] }), { people: [{ text: "hf.AAAA" }] });
  assert.equal(masker([])("Qiao Jin"), "Qiao Jin");
  const m2 = masker([{ h: "x-a1", ref: "hf.BBBB", name: "Ann Lee", label: "PhD student", aff: "Tiny Lab (Oslo)", inst: "a company" }]);
  assert.equal(m2("Ann Lee（@x-a1 · Tiny Lab）"), "PhD student（hf.BBBB · a company）");
});

test("an event hides its people unless its record opens them or lists one as open", () => {
  const ns = (desc, members) => ({ ids: ["neurips-2026", "aie"], desc: { "neurips-2026": desc, aie: {} }, members: { "neurips-2026": new Map(members.map((h) => [h, { handle: h }])), aie: new Map([["amy", {}]]) } });
  assert.equal(hiddenIn(ns({}, ["bob"]), "bob"), true);
  assert.equal(hiddenIn(ns({ identity: "open" }, ["bob"]), "bob"), false);
  assert.equal(hiddenIn(ns({ open: ["bob"] }, ["bob"]), "bob"), false);
  assert.equal(hiddenIn(ns({}, ["bob"]), "amy"), false);
});

test("a person's own choice wins over the event's switch, both ways", () => {
  const ns = (desc) => ({ ids: ["neurips-2026"], desc: { "neurips-2026": desc }, members: { "neurips-2026": new Map([["bob", {}]]) } });
  assert.equal(hiddenIn(ns({ identity: "open" }), "bob", { bob: "hidden" }), true);
  assert.equal(hiddenIn(ns({ identity: "hidden" }), "bob", { bob: "open" }), false);
  assert.equal(hiddenIn(ns({ identity: "open" }), "bob", {}), false);
});

import { stealthLook } from "../../relink-relay/live/network/hidden-figure.js";
test("a hidden picture gets the look's shape only", async () => {
  const env = { PERSON: { idFromName: (n) => n, get: () => ({ profile: async () => ({ name: "Ann", look: { template: "desk", palette: "p1", seed: 3, words: ["my paper"], name: "Ann", line: "x", props: ["mug"] } }) }) } };
  assert.deepEqual(await stealthLook(env, "ann"), { template: "desk", palette: "p1", props: ["mug"], seed: 3 });
  assert.equal(await stealthLook({}, "ann"), null);
});

import { openLook } from "../../relink-relay/live/network/hidden-figure.js";
test("someone the viewer may see gets the whole look, without quotes, links or asks", async () => {
  const env = { PERSON: { idFromName: (n) => n, get: () => ({ profile: async () => ({ look: { template: "desk", words: ["agents"], name_t: "Ann", quotes: ["q"], asks: ["a"], url: "x", brand: "b" } }) }) } };
  assert.deepEqual(await openLook(env, "ann"), { template: "desk", words: ["agents"], name_t: "Ann", brand: "b" });
});

import { roleOf } from "../../relink-relay/live/network/hidden-figure.js";
test("a role that holds their name or institution becomes Researcher", () => {
  assert.equal(roleOf({ name: "Test person A (sim)", current_role: "Test person A (sim)", focus: "agents" }).en, "Researcher");
  assert.equal(roleOf({ name: "Qiao Jin", affiliation: "NIH", current_role: "NIH researcher", focus: "" }).en, "Researcher");
  assert.equal(roleOf({ name: "Ann Lee", current_role: "PhD student", focus: "Self-Compacting Language Model Agents" }).en, "PhD student");
});

test("what a person reads never shows the ref or the @handle", () => {
  const m = masker([{ h: "x-a1", ref: "hf.BBBBBBBBBBBBBBBBBBBBBBBB", name: "Ann Lee", label: "PhD student · RL", aff: "MIT", inst: "MIT" }], { refs: false });
  assert.equal(m("1. Ann Lee (@x-a1 · MIT) wants to meet you"), "1. PhD student · RL (MIT) wants to meet you");
  assert.equal(m("Ann Lee（@x-a1）"), "PhD student · RL");
  assert.ok(!/hf\.|@x-a1/.test(m("@x-a1 and x-a1")));
});
