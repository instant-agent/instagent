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
export const WEB_REPLY_GENERATION = "web:reply_generation";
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

// A proxy can finish reading a stream after its browser has gone. The browser's
// random turn ID is scoped to its authenticated contact; the copy expires in KV.
export function webReplyKey(contact, id) {
  return /^web-[a-z0-9]{6,16}$/.test(contact) && typeof id === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
    ? `web:reply:${contact}:${id}` : null;
}

export async function saveWebReply(kv, key, text, generation) {
  if (key && text && generation !== undefined) await kv.put(key, JSON.stringify({ text, generation }), { expirationTtl: 300 });
}

export function keepPersonalWebReply(storage, item) {
  return storage.transaction(async txn => {
    const stored = await txn.get(["conn:inbox", WEB_REPLY_GENERATION]);
    const generation = stored.get(WEB_REPLY_GENERATION) || null;
    if (item.replyOwner && item.replyGeneration !== generation) return;
    await txn.put("conn:inbox", [...(stored.get("conn:inbox") || []), item].slice(-20));
  });
}

export function takePersonalWebReplies(storage, contact, replyKey) {
  return storage.transaction(async txn => {
    const stored = await txn.get(["conn:inbox", WEB_REPLY_GENERATION]);
    const generation = stored.get(WEB_REPLY_GENERATION) || null;
    const inbox = stored.get("conn:inbox") || [];
    const remaining = [], lines = [];
    let reply = null;
    for (const item of inbox) {
      if (!item.missed || (item.replyOwner && item.replyOwner !== contact)) remaining.push(item);
      else if (!item.replyOwner || item.replyGeneration === generation) {
        if (replyKey && item.replyKey === replyKey) reply = item.text;
        else if (item.text) lines.push(item.text);
      }
    }
    if (remaining.length < inbox.length) {
      if (remaining.length) await txn.put("conn:inbox", remaining);
      else await txn.delete("conn:inbox");
    }
    const text = lines.join("\n\n") || null;
    return replyKey ? { text, reply, generation } : text;
  });
}
