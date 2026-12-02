// On the original event's day, attach its poster to the first visible reply only.
export function webReplyParts(emit, decorate, record) {
  return async (value, extra) => {
    const part = decorate(value);
    record(part);
    return extra ? emit(part, extra) : emit(part);
  };
}

export function firstWebPoster({ enabled, contact, day, now, previousMessages, poster }) {
  let pending = enabled && /^web-s/.test(String(contact)) &&
    day === new Date(now + 8 * 36e5).toISOString().slice(0, 10) && !previousMessages();
  return text => {
    if (!pending || typeof text !== "string" || !text.trim() || text.startsWith("[[")) return text;
    pending = false;
    return poster(text) + "\n\n" + text;
  };
}
