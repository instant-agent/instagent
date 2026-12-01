// The welcome on entering a chat (11-02): sent once per contact, and marked so their first message does not repeat it.
// It is the contact's event's own (welcomeFor: the thread's nodeWelcome, node-config.js `hello`), not AIE Shanghai's
// built-in one for everyone (11-29: neu.rip sends people to the shared Feishu, DingTalk and WeChat bots, whose entry
// greeting was always "欢迎来到 AI Engineer Shanghai"). An event without a fixed welcome sends none here and is not
// marked, so their first message is answered as any other.
export async function entryWelcome(env, kind, who, im, send, { pulse, pulseWho, imContact, welcomeFor }) {
  await pulse(env, { kind: "entry", ch: kind, who: pulseWho(`${kind}:${who}`) });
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

// What the model is told for a greeting in an event with no welcome menu of its own (NeurIPS): greet in one line as the
// network, with the event this conversation is in, in this turn's language (11-30, iMessage at NeurIPS: after "新会话",
// "hi" got "Hi! I'm a network…" in English, with no word of NeurIPS, in a conversation held in Chinese).
// event: the event's name; self: what the network calls itself there; intro: its self-introduction rule (selfIntro).
export function welcomeLineInfo(event, self, intro, zh) {
  const ev = event || "this event";
  return `${ev} has no menu of its own here: greet them in a line as ${self}.${intro} Say in that line that this is ${ev} (the event they are in here, e.g. ${zh ? `"在 ${ev}"` : `"here at ${ev}"`}), never another event, and answer what they asked. Write it in ${zh ? "Chinese (简体中文)" : "English"}, the language of this conversation. Say nothing about on-site facts (WiFi, food, venue, map, help) unless they ask about one.`;
}
