// One production ContactThread coordinates the tester codes, not the individual IM contacts.
// KV remains the enrollment view for older Relay versions. Publish a durable intent before
// updating KV, and make new readers use that intent even if the compatibility write fails.
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LABEL_MAX = 80, CODES_MAX = 200, RECEIPTS_MAX = 256, RECEIPT_MS = 86_400_000;
const requestKey = /^[A-Za-z0-9_-]{16,128}$/;
const KEY = 'testcodes', LEGACY_BACKUP = 'testcodes:legacy-backup';
export const TEST_CODES_OBJECT = '_im-test-codes';

const codePrefix = prefix => String(prefix || 'T').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'T';
export function newCode(prefix = 'T', bytes = crypto.getRandomValues(new Uint8Array(8))) {
  return `${codePrefix(prefix)}-${[...bytes].map(b => ABC[b % ABC.length]).join('')}`;
}
const codeOf = x => String(x?.code || x || '').toUpperCase();

async function readLegacy(kv) {
  const raw = await kv.get(KEY, 'json');
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new Error('testcodes is not a list');
  return raw;
}

export class TestCodes {
  #writes = Promise.resolve();
  constructor(storage, kv) {
    this.storage = storage;
    this.kv = kv;
  }
  async #read() {
    return await this.storage.get(KEY) ?? { codes: await readLegacy(this.kv), legacy: true };
  }
  async has(code) {
    const state = await this.#read(), candidate = codeOf(code);
    // Newly issued codes do not enroll anyone until the mutation is acknowledged. Revokes fail closed.
    return state.pending?.code !== candidate && state.codes.some(x => codeOf(x) === candidate);
  }
  async #publish(state) {
    // KV permits only one write per key per second; persist the attempt timestamp across eviction.
    const wait = 1_050 - (Date.now() - (state.attemptedAt || 0));
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    const attemptedAt = Date.now();
    await this.storage.put(KEY, { ...state, attemptedAt });
    await this.kv.put(KEY, JSON.stringify(state.codes));
    const now = Date.now();
    const receipts = (state.receipts || []).filter(r => r.expires > now);
    if (state.pendingCreate) receipts.push({ ...state.pendingCreate, result: state.pending, expires: now + RECEIPT_MS });
    const committed = { codes: state.codes, attemptedAt: now, receipts };
    await this.storage.put(KEY, committed);
    return committed;
  }
  async manage(method, code, body, key = null) {
    if (method === 'GET') {
      const { codes, pending } = await this.#read();
      return [200, { codes: codes.map(x => ({ code: codeOf(x), label: String(x?.label || '') })), ...(pending ? { syncPending: true } : {}) }];
    }
    if (method !== 'POST' && method !== 'DELETE') return [405, { error: 'GET, POST or DELETE' }];
    if (key !== null && (method !== 'POST' || typeof key !== 'string' || !requestKey.test(key))) {
      return [400, { error: 'invalid Idempotency-Key' }];
    }
    const label = method === 'POST' ? String(body?.label || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, LABEL_MAX) : '';
    const prefix = method === 'POST' ? codePrefix(body?.prefix) : '';
    if (method === 'POST' && !label) return [400, { error: 'label required: who the code is for' }];
    // Storage gates don't serialize external KV I/O. This queue covers the compatibility write too;
    // after eviction the pending intent is replayed before any subsequent mutation can replace it.
    const next = this.#writes.then(async () => {
      let state = await this.#read();
      if (state.pending) {
        const pending = state.pending;
        state = await this.#publish(state);
        if (method === 'DELETE' && pending.removed === codeOf(code)) return [200, pending];
      }
      const receipts = (state.receipts || []).filter(r => r.expires > Date.now());
      if (key !== null) {
        const previous = receipts.find(r => r.key === key);
        if (previous) {
          if (previous.result.label !== label || previous.prefix !== prefix) return [409, { error: 'Idempotency-Key already used for a different issuance' }];
          if (!state.codes.some(x => codeOf(x) === previous.result.code)) return [409, { error: 'the code from this issuance was revoked' }];
          return [201, previous.result];
        }
        if (receipts.length >= RECEIPTS_MAX) return [429, { error: 'too many code issuance requests; retry later' }];
      }
      let codes, result;
      if (method === 'POST') {
        if (state.codes.length >= CODES_MAX) return [409, { error: `at most ${CODES_MAX} codes; take some back first` }];
        let c = newCode(prefix);
        while (state.codes.some(x => codeOf(x) === c) || receipts.some(r => r.result.code === c)) c = newCode(prefix);
        codes = [...state.codes, { code: c, label }];
        result = { code: c, label, count: codes.length };
      } else {
        const removed = codeOf(code);
        codes = state.codes.filter(x => codeOf(x) !== removed);
        if (codes.length === state.codes.length) return [404, { error: 'no such code' }];
        result = { removed, count: codes.length };
      }
      const intent = { codes, pending: result, attemptedAt: state.attemptedAt || 0, receipts,
        ...(key !== null ? { pendingCreate: { key, prefix } } : {}) };
      if (state.legacy) {
        // One local storage commit preserves the old value before any write to the shared KV key.
        await this.storage.put({ [KEY]: intent, [LEGACY_BACKUP]: state.codes });
      } else {
        await this.storage.put(KEY, intent);
      }
      await this.#publish(intent);
      return [method === 'POST' ? 201 : 200, result];
    });
    this.#writes = next.catch(() => {});
    return next;
  }
}

export async function testCodesRoute(env, registry, method, code, body, key = null) {
  if (env.RELAY_ENV === 'staging') return [409, { error: 'test codes live on production; ask production’s /admin/testcodes' }];
  try {
    const store = registry();
    if (method === 'POST' && key !== null) {
      if (!requestKey.test(key)) return [400, { error: 'invalid Idempotency-Key' }];
      // Routing a keyed request to an old object that ignores the key would issue duplicates.
      return await store.issueTestCodeOnce(body, key);
    }
    return await store.manageTestCodes(method, code, body);
  }
  catch { return [503, { error: 'test code storage unavailable; check the list before retrying' }]; }
}

export async function individualTestCodeAllowed(registry, code) {
  try { return await registry().hasTestCode(code) === true; }
  catch { return false; }
}
