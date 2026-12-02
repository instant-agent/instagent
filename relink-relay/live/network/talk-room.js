// Each talk|<id> ContactThread holds the poll and the cards showing its results.
export class TalkRoom {
  constructor(storage) {
    this.storage = storage;
  }

  async vote(voter, option, channel) {
    const previous = await this.storage.get(`tv:${voter}`);
    const tally = await this.storage.get("t:tally") || {};
    if (!previous || previous.o !== option || previous.ch !== channel) {
      if (previous) {
        const key = `${previous.o}|${previous.ch}`;
        tally[key] = Math.max(0, (tally[key] || 0) - 1);
      }
      const key = `${option}|${channel}`;
      tally[key] = (tally[key] || 0) + 1;
      await this.storage.put({
        [`tv:${voter}`]: { o: option, ch: channel, at: Date.now() },
        "t:tally": tally,
        "t:ver": (await this.storage.get("t:ver") || 0) + 1,
      });
    }
    return { ...await this.state(), mine: option };
  }

  async comment(voter, label, text, channel) {
    const last = await this.storage.get(`tl:${voter}`) || 0;
    const now = Date.now();
    if (now - last < 8000) return { slow: true };
    const recent = await this.storage.get("t:recent") || [];
    const comment = { label, text, ch: channel, at: now };
    await this.storage.put({
      [`tc:${now}:${voter.slice(-8)}`]: { ...comment, voter },
      [`tl:${voter}`]: now,
      "t:recent": [...recent, comment].slice(-30),
      "t:nc": (await this.storage.get("t:nc") || 0) + 1,
      "t:ver": (await this.storage.get("t:ver") || 0) + 1,
    });
    return this.state();
  }

  async state() {
    const values = await this.storage.get(["t:tally", "t:recent", "t:nc", "t:ver", "t:cards", "t:pushed", "t:refreshed"]);
    return {
      tally: values.get("t:tally") || {},
      recent: values.get("t:recent") || [],
      nc: values.get("t:nc") || 0,
      ver: values.get("t:ver") || 0,
      cards: values.get("t:cards") || [],
      pushed: values.get("t:pushed") || 0,
      refreshed: values.get("t:refreshed") || 0,
    };
  }

  async markPushed(again) {
    if (await this.storage.get("t:pushed") && !again) return false;
    await this.storage.put("t:pushed", Date.now());
    return true;
  }

  async sent(cards) {
    const current = await this.storage.get("t:cards") || [];
    await this.storage.put("t:cards", [...current, ...cards].slice(-2000));
  }

  async refreshed() {
    await this.storage.put("t:refreshed", Date.now());
  }

  async comments() {
    return [...(await this.storage.list({ prefix: "tc:" })).values()];
  }
}
