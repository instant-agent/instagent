// The language a turn keeps when the newest message has none of its own ("hi", "1", an emoji, a picture with no words):
// the one they last wrote in, whatever the model guesses. The record is read first; after a new session it is empty, so
// the language of their last turn (h:zh, kept across a new session) decides.
// langOf(text): "zh", "en" or null for a message's own language. Returns "zh", "en" or null (nothing to keep).
export function keptTurnLang(text, log, lastZh, langOf) {
  if (langOf(text)) return null;
  const last = [...log || []].reverse().find((x) => x?.from === "user" && langOf(x.text));
  if (last) return langOf(last.text);
  return typeof lastZh === "boolean" ? (lastZh ? "zh" : "en") : null;
}
