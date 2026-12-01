// instagent-neurips-contacts (11-29, docs/INVITEE-CONTEXT.md §4–6): the contacts service for the private NeurIPS D1
// (instagent-neurips-private-rnd). It has no address of its own: www.neu.rip reaches it over a service binding
// (CONTACTS, entrypoint Contacts) only after checking the visitor's own invitation, and every method names one invitee.
// Logs carry the operation and its timing, never an id's contacts.
import { WorkerEntrypoint } from "cloudflare:workers";
import { observeWorker, withService, observeEnv, logSpan } from "../../relink-relay/live/observability.js";
import { createContacts } from "./contacts.js";

const SERVICE = "instagent-neurips-contacts";

export class Contacts extends WorkerEntrypoint {
  constructor(ctx, env) { super(ctx, observeEnv(env)); }
  #run(op, fn) { return withService(SERVICE, this.env, () => logSpan(`rpc.${op}`, {}, () => fn(createContacts(this.env.PRIV)))); }
  candidatesFor(id) { return this.#run("candidates", (c) => c.candidatesFor(id)); }
  reveal(id, ref) { return this.#run("reveal", (c) => c.reveal(id, ref)); }
  decide(id, ref, yes) { return this.#run("decide", (c) => c.decide(id, ref, !!yes)); }
  opened(id) { return this.#run("opened", (c) => c.opened(id)); }
  accept(id) { return this.#run("accept", (c) => c.accept(id)); }
  seedFor(id) { return this.#run("seed", (c) => c.seedFor(id)); }
  bindHandle(id, handle) { return this.#run("bindHandle", (c) => c.bindHandle(id, handle)); }
  seeded(id, handle) { return this.#run("seeded", (c) => c.seeded(id, handle)); }
}

export default observeWorker(SERVICE, {
  fetch() { return new Response("not found", { status: 404 }); },
});
