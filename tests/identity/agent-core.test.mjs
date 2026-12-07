import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hParse } from "../../instagent/harness-turn.js";

const looseJSON = (t) => JSON.parse(t);

test("calls written as a bare array are read as calls, never shown", () => {
  const o = hParse('[{"tool":"lookup","args":{"q":"sampler"}},{"tool":"status","args":{}}]', looseJSON);
  assert.deepEqual(o.calls.map((c) => c.tool), ["lookup", "status"]);
  assert.equal(o.say, "");
  assert.equal(hParse("[1, 2]", looseJSON), null);
});

const relay = readFileSync(new URL("../../instagent/relay-runtime.js", import.meta.url), "utf8");
const ci = relay.indexOf("async function claimWho(env, said) {");
const claimWho = new Function(`${relay.slice(ci, relay.indexOf("\n}\n", ci) + 2)}; return claimWho;`)();
const dir = [{ handle: "agents", name: "Agents Lab" }, { handle: "gracelin", name: "Grace Lin" }, { handle: "sampleperson", name: "Sample Person" }, { handle: "sam-t1a2b3", name: "Sam Tao" }];
const env = { RL: { get: async () => dir } };

test("a sentence that only begins like a claim is none", async () => {
  assert.equal(await claimWho(env, "agents that plan are what I want"), null);
  assert.equal(await claimWho(env, "Grace, a student"), null);
  assert.equal(await claimWho(env, "sampleperson 的朋友"), null);
  assert.equal(await claimWho(env, "agents"), null);
});
test("an @handle, a coded handle, or one name exactly is a claim", async () => {
  assert.equal(await claimWho(env, "@sampleperson"), "sampleperson");
  assert.equal(await claimWho(env, "sam-t1a2b3"), "sam-t1a2b3");
  assert.equal(await claimWho(env, "Grace Lin."), "gracelin");
  assert.equal(await claimWho(env, "Sample Person"), "sampleperson");
});

const thread = readFileSync(new URL("../../instagent/contact-thread.js", import.meta.url), "utf8");
const ti = thread.indexOf("  async inbound(contact, text, threadRef, onPart, att = [], sender = null, onStatus, remoteLogContext = undefined) {");
const method = thread.slice(ti, thread.indexOf("  async inboundOne(", ti)).replace(/\n\s*\/\/[^\n]*/g, "").trim();
const logged = [], logger = { log: (...a) => logged.push(a) };
const turnClass = (wait, body) => new Function("TURN_WAIT_MS", "projectLog", `return class { ${method}\n async inboundOne(contact, text) { ${body} } }`)(wait, logger);

test("a second message waits for the turn before it, in the order they arrived", async () => {
  const T = turnClass(90e3, "this.log.push('start ' + text); await new Promise((r) => setTimeout(r, text === 'first' ? 60 : 5)); this.log.push('end ' + text); return text;");
  const t = new T(); t.log = [];
  const a = t.inbound("c", "first"), b = t.inbound("c", "second");
  assert.deepEqual(await Promise.all([a, b]), ["first", "second"]);
  assert.deepEqual(t.log, ["start first", "end first", "start second", "end second"]);
});
test("a turn that never ends holds the next one only up to TURN_WAIT_MS", async () => {
  const T = turnClass(30, "if (text === 'stuck') return new Promise(() => {}); return text;");
  const t = new T();
  t.inbound("c", "stuck");
  const t0 = Date.now();
  assert.equal(await t.inbound("c", "next"), "next");
  assert.ok(Date.now() - t0 < 1000);
  assert.ok(logged.some((a) => a[0] === "turn wait" && /"capped":true/.test(a[1])));
});
test("a failed turn releases the next", async () => {
  const T = turnClass(90e3, "if (text === 'bad') throw new Error('x'); return text;");
  const t = new T();
  await assert.rejects(t.inbound("c", "bad"));
  assert.equal(await t.inbound("c", "ok"), "ok");
});
