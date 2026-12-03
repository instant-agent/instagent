// The welcome on entering a chat: sent once per contact, and marked so their first message does not repeat it.
// It is the contact's node's own (welcomeFor: the thread's nodeWelcome, node-config.js `hello`). A node without a fixed
// welcome sends none here and is not marked, so their first message is answered as any other.
export async function entryWelcome(env, kind, who, im, send, { imContact, welcomeFor }) {
  const context = await imContact(env, kind, who, im);
  if (!context) return false;
  const key = `welcomed:${context.contact}`;
  if (await env.RL.get(key)) return false;
  const W = await Promise.resolve().then(() => welcomeFor(context.contact)).catch(() => null);
  if (!W) return false;
  await send(W);
  await env.RL.put(key, "1", { expirationTtl: 180 * 86400 });
  return true;
}

// What the model is told for a greeting in a node with no welcome menu of its own: greet in one line as the agent, naming
// the node this conversation is in, in this turn's language.
// event: the node's name; self: what the agent calls itself there; intro: its self-introduction rule (selfIntro).
export function welcomeLineInfo(event, self, intro, zh) {
  const ev = event || "this event";
  return `${ev} has no menu of its own here: greet them in a line as ${self}.${intro} Say in that line that this is ${ev} (the event they are in here, e.g. ${zh ? `"在 ${ev}"` : `"here at ${ev}"`}), never another event, and answer what they asked. Write it in ${zh ? "Chinese (简体中文)" : "English"}, the language of this conversation. Say nothing about on-site facts (WiFi, food, venue, map, help) unless they ask about one.`;
}
