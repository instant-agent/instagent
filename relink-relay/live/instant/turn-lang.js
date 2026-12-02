// The language a turn keeps when the newest message has none of its own ("hi", "Knock", "1", an emoji, a picture with
// no words): the one they last wrote in, whatever the model guesses (11-23 rerun c001: an English tester's "Knock" was
// confirmed in Traditional Chinese). The record is read first; after "新会话" it is empty, so the language of their
// last turn (h:zh, kept across a new session) decides (11-30, iMessage: "新会话" then "hi" in a Chinese conversation
// was answered "Hi! I'm a network…" in English).
// langOf(text): "zh", "en" or null for a message's own language. Returns "zh", "en" or null (nothing to keep).
export function keptTurnLang(text, log, lastZh, langOf) {
  if (langOf(text)) return null;
  const last = [...log || []].reverse().find((x) => x?.from === "user" && langOf(x.text));
  if (last) return langOf(last.text);
  return typeof lastZh === "boolean" ? (lastZh ? "zh" : "en") : null;
}
