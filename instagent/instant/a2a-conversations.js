// On the authenticated caller's ContactThread. A peer may issue its own context ID
// or answer statelessly. Only the latter needs a short transcript on the next turn.
const DAY = 864e5;
const REPLAY_BYTES = 32768;
const replaySize = (reply) => new TextEncoder().encode(JSON.stringify(reply)).length;
export class A2aConversations {
  constructor(storage) {
    this.storage = storage;
    this.busy = new Set();
    this.generation = 0;
  }

  async clear() {
    this.generation++;
    const resetId = crypto.randomUUID();
    await this.storage.transaction(async (tx) => {
      const recent = await tx.get("a2a:recent") || [];
      await tx.delete([...recent, "a2a:recent"]);
      await tx.put("a2a:reset", resetId);
    });
  }

  async send(key, scope, messageId, questionHash, question, deliver) {
    if (this.busy.has(key)) return { error: "A turn in this conversation is still in progress" };
    this.busy.add(key);
    const generation = this.generation;
    try {
      const storage = this.storage;
      const stored = await storage.get([key, "a2a:reset"]);
      const old = stored.get(key);
      const state = old?.scope === scope && Date.now() - old.at < DAY ? old : null;
      // The last receipt retains the original storage shape for existing conversations.
      const receipts = [];
      if (state?.messageId) receipts.push({ messageId: state.messageId, questionHash: state.questionHash, reply: state.reply });
      receipts.push(...(state?.earlier || []));
      const seen = messageId && receipts.find((entry) => entry.messageId === messageId);
      if (seen) {
        if (seen.questionHash !== questionHash) return { error: "Message ID was already used for another question" };
        return seen.reply ? { reply: seen.reply, replayed: true } : { error: "The message was delivered; its reply is outside the replay budget" };
      }

      let reply;
      try {
        reply = await deliver(state?.peerId || null, state?.history || [], stored.get("a2a:reset"));
      } catch (e) { return { error: String(e?.message || e) }; }
      const peerId = reply.peerContextId || state?.peerId || null;
      let history = state?.history || [];
      if (peerId) history = [];
      else if (reply.answered_by !== "snapshot") {
        history = [...history,
          { role: "user", content: question.slice(0, 2000) },
          { role: "assistant", content: reply.answer.slice(0, 2000) }].slice(-8);
      }
      reply.relayMessageId = crypto.randomUUID();
      const replyBytes = messageId ? replaySize(reply) : 0;
      const replay = messageId && replyBytes <= REPLAY_BYTES ? reply : null;
      let remaining = REPLAY_BYTES - (replay ? replyBytes : 0);
      const earlier = receipts.slice(0, messageId ? 3 : 4).map((entry) => {
        const size = entry.reply ? replaySize(entry.reply) : 0;
        if (size > remaining) return { ...entry, reply: null };
        remaining -= size;
        return entry;
      });
      await storage.transaction(async (tx) => {
        const recent = (await tx.get("a2a:recent") || []).filter((k) => k !== key);
        if (generation !== this.generation) return;
        recent.unshift(key);
        const evicted = recent.splice(16);
        if (evicted.length) await tx.delete(evicted);
        await tx.put({ "a2a:recent": recent, [key]: {
          scope, peerId, history, at: Date.now(), messageId, questionHash, reply: replay, earlier,
        } });
      });
      return { reply };
    } finally {
      this.busy.delete(key);
    }
  }
}
