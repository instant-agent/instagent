// One part of a turn, as every channel's sender receives it: words, or a picture marker with the words that go with it.
//   [[img:/api/d/<deck>/c<n>.jpg]] caption   a person card of a deck (its public address: deckUrl)
//   [[img:/api/p/<token>.jpg]] caption       a person's photo (KV photo:<handle>, found by photo:tok:<token>)
//   the programme marker (format.programImage, owned by the entry with its addresses)
// A sender asks once what a part is and decides how its app shows that kind; a kind it does not show goes on as words
// (turnText), as before.
const DECK = /^\[\[img:\/api\/d\/([a-f0-9]{10,24})\/(c\d+)\.jpg\]\]\s*([\s\S]*)$/;
const PHOTO = /^\[\[img:\/api\/p\/([a-f0-9]{16,32})\.jpg\]\]\s*([\s\S]*)$/;

export const deckUrl = (deck, card) => `https://aie.and.bot/d/${deck}/${deck}-${card}.jpg`;
export const deckKey = (deck, card) => `deckimg:${deck}:${card}:jpg`;

// value: the part as sent; programImage: the programme marker's pattern. The text returned is the part, trimmed.
export function readPart(value, programImage) {
  const text = String(value || "").trim();
  const deck = text.match(DECK);
  if (deck) return { kind: "deck", text, deck: deck[1], card: deck[2], caption: deck[3] };
  const photo = text.match(PHOTO);
  if (photo) return { kind: "photo", text, token: photo[1], caption: photo[2] };
  const programme = programImage ? text.match(programImage) : null;
  if (programme) return { kind: "programme", text, match: programme, caption: programme[3] };
  return { kind: "text", text };
}
