// What the Workers runtime gives a module as cloudflare:workers, enough to construct a class in Node: the tests drive
// the class's own methods over SQLite (person-agent-harness.mjs), never the runtime.
export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
export class EmailMessage {}
