// A web chat turn that is still being answered, and where its reply waits when the page that asked has gone
// (11-28: a refresh during an answer showed "没连上" and the reply came only on the next minute's /held, or never on
// another browser of the same person).
//
// The turn's own thread notes it while it runs (web:turn), so whichever page of theirs asks /held can say "still
// answering" and ask again soon. The note carries the turn's id: a second turn on the same chat replaces it, and only
// the turn that wrote it clears it. A note older than WEB_TURN_MS is a turn whose Worker was cut off: not busy. Kept
// near the longest real turn, so a page waiting on a lost one hears "not busy" soon and can say so (the page keeps its
// own note five minutes)

export const WEB_TURN_KEY = "web:turn";
export const WEB_TURN_MS = 3 * 60e3;

export async function webTurnBegin(storage, id, now = Date.now()) {
  await storage.put(WEB_TURN_KEY, { id: String(id), at: now });
}

export async function webTurnEnd(storage, id) {
  const cur = await storage.get(WEB_TURN_KEY);
  if (cur && cur.id === String(id)) await storage.delete(WEB_TURN_KEY);
}

export async function webTurnBusy(storage, now = Date.now()) {
  const cur = await storage.get(WEB_TURN_KEY);
  return !!cur && now - Number(cur.at || 0) < WEB_TURN_MS;
}

// Is a turn of theirs running on this chat, or on the web chat the same person last wrote from (another browser or
// device)? deps: busyOn(contact) -> bool, personOf(contact) -> handle|null, lastContactOf(handle) -> contact|null.
// Any lookup that fails counts as not busy: the page then keeps to its usual once-a-minute /held.
export async function webBusy(deps, contact) {
  if (await deps.busyOn(contact).catch(() => false)) return true;
  const h = await Promise.resolve().then(() => deps.personOf(contact)).catch(() => null);
  if (!h) return false;
  const last = await Promise.resolve().then(() => deps.lastContactOf(h)).catch(() => null);
  if (!last || last === contact || !String(last).startsWith("web-")) return false;
  return await deps.busyOn(last).catch(() => false);
}

// The reply of a turn whose page went away. With personBox on and the chat belonging to a person, it waits in the
// person's box, which any of their pages takes once on /held; otherwise in this chat's own inbox, as before.
// deps: personBox (bool), personOf(contact), putPerson(handle, text), putChat(text). Returns where it went.
export async function keepMissedReply(deps, contact, reply) {
  const text = String(reply || "").trim();
  if (!text) return "none";
  if (deps.personBox) {
    const h = await Promise.resolve().then(() => deps.personOf(contact)).catch(() => null);
    if (h) {
      try { await deps.putPerson(h, text); return "person"; }
      catch { /* kept on this chat instead */ }
    }
  }
  await deps.putChat(text);
  return "chat";
}
