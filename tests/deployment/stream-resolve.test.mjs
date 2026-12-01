// A streamed answer comes back with renamed bots as their ids, as a plain call does (11-27: the people pick streamed
// "mahimasachan", the code keyed by "mahimasachan-td2485852" dropped her, and the answer described someone with no card)
import test from "node:test";
import assert from "node:assert/strict";
import { handlesSet } from "../../relink-relay/live/handles.js";
import { llmStream } from "../../relink-relay/live/model-client.js";

test("the streamed text and every partial read hold ids", async () => {
  handlesSet({ shown: { "mahimasachan-td2485852": "mahimasachan" }, byShown: { mahimasachan: "mahimasachan-td2485852" } });
  let sent = "";
  const text = '{"intro":"x","matches":[{"handle":"mahimasachan","fit":"strong","why":"FDE"}]}';
  const env = { RL: { get: async () => ({ shown: { "mahimasachan-td2485852": "mahimasachan" }, byShown: { mahimasachan: "mahimasachan-td2485852" } }) }, BIO_LLM: { chatStream: async ({ messages }) => { sent = messages.map((m) => m.content).join("\n"); return new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(text + "\u0000END:stop")); c.close(); } }); } } };
  const seen = [];
  const out = await llmStream(env, [{ role: "user", content: "roster: @mahimasachan-td2485852" }], 200, (t) => { seen.push(t); });
  assert.match(sent, /@mahimasachan\b(?!-)/);
  assert.match(out, /"handle":"mahimasachan-td2485852"/);
  assert.ok(seen.every((t) => !/"handle":"mahimasachan"/.test(t)));
});
