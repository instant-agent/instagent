// The real PersonAgent (relink-relay/live/context/person-agent.js), imported as deployed and run in Node over an
// in-memory SQLite: the tests call its methods and check what it returns and keeps, instead of evaluating its source
// with stand-ins pasted in (11-29, tests/AGENTS.md). The embedding model is env.embed(texts), behind the module's own
// batching and retries (embedding.js); a test that wants a piece to fail returns [] for it.
import { DatabaseSync } from 'node:sqlite';
import { live } from './live-modules.mjs';

const { createPersonAgent } = await live('context/person-agent.js');

export function agentClass(deps = {}) {
  return createPersonAgent({ testEnvKeys: async () => {}, llmJSON: async () => { throw new Error('no model in this test'); }, looseJSON: (t) => JSON.parse(t), focusLabel: (x) => x, agendaBlock: async () => '', ...deps });
}

// env.embed(texts) → one vector per text ([] for a failure), read at each call so a test may swap it (a.env.embed = …);
// everything else on env as the test gives it
export function envOf({ embed = (texts) => texts.map(() => [1, 2]), ...rest } = {}) {
  const env = { embed, ...rest };
  env.AI = { run: async (_model, input) => ({ data: await env.embed(input.documents || input.queries || []) }) };
  return env;
}

export async function agent(t, { deps, env, Agent } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)');
  const kv = {
    get(k) { const r = db.prepare('SELECT value FROM kv WHERE key=?').get(k); return r && JSON.parse(r.value); },
    put(k, v) { db.prepare('INSERT OR REPLACE INTO kv VALUES (?,?)').run(k, JSON.stringify(v)); },
    delete(k) { db.prepare('DELETE FROM kv WHERE key=?').run(k); },
  };
  const storage = { kv, ...kv,
    async list({ prefix = '' } = {}) {
      return new Map(db.prepare('SELECT key, value FROM kv WHERE substr(key, 1, ?) = ?').all(prefix.length, prefix).map(({ key, value }) => [key, JSON.parse(value)]));
    },
    sql: { exec(q, ...args) {
      if (q.trimStart().startsWith('CREATE')) return db.exec(q);
      const rows = db.prepare(q).all(...args);
      return { toArray: () => rows, one: () => {
        if (rows.length !== 1) throw new Error(`Expected one SQL row, got ${rows.length}`);
        return rows[0];
      } };
    } },
    transactionSync(fn) {
      db.exec('BEGIN');
      try { const value = fn(); db.exec('COMMIT'); return value; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  let ready;
  const Cls = Agent || agentClass(deps);
  const a = new Cls({ storage, blockConcurrencyWhile: (fn) => { ready = fn(); return ready; } }, envOf(env));
  await ready;
  return { a, kv, db, storage };
}
