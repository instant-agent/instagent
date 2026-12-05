import { DurableObject } from "cloudflare:workers";
import { IdentityStore } from "./identity-store.mjs";

// A dedicated coordinator for small authorization records. It does not proxy
// conversations, generation, material uploads, or other application traffic.
export class IdentityRegistry extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = new IdentityStore(ctx.storage);
  }

  async call(op, input) {
    const result = await this.store.call(op, input);
    if ((op === "createSession" || op === "begin" || op === "claim" || op === "offer" || op === "rate" || op === "rotateSession") && !await this.ctx.storage.getAlarm()) {
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
    }
    return result;
  }

  async alarm() {
    const { nextAlarm } = await this.store.cleanup();
    if (nextAlarm) await this.ctx.storage.setAlarm(nextAlarm);
  }
}
