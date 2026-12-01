import { findPeople } from '../../../relink-relay/live/network/discovery.js';
import { invalidateNodeState } from '../../../relink-relay/live/network/scope.js';

export function discoveryFixture(people, { values = {}, bindings = {}, embed = () => [1], ...overrides } = {}) {
  invalidateNodeState();
  const store = new Map(Object.entries({ 'dir:full': people, ...values }));
  const prompts = [], retrieved = [];
  const env = {
    RL: { get: async (key) => store.get(key) ?? null },
    AI: { run: async (_, { queries }) => ({ data: queries.map(embed) }) },
    ...bindings,
  };
  const deps = {
    httpError: (message, status) => Object.assign(new Error(message), { status }),
    looseJSON: JSON.parse,
    presetsAll: async () => store.get('presets') || {},
    selfEntry: async (_, h) => store.get(`unlisted:${h}`)?.entry,
    evidence: async (_, h, q, n, grant) => { retrieved.push({ h, q, n, grant }); return []; },
    stream: async (_, messages) => { prompts.push(messages); return '{"intro":"Nobody here works on this.","matches":[]}'; },
    ...overrides,
  };
  return { search: (options) => findPeople(env, options, deps), prompts, retrieved };
}
