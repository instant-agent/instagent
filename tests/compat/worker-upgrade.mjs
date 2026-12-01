// Run from a checkout with bio/worker's pinned dependencies installed.
// Usage: node tests/compat/worker-upgrade.mjs /path/to/old-checkout
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectScenario } from './connect.mjs';
import { personScenario } from './person.mjs';
import { talkScenario } from './talk.mjs';
import { webReplyScenario } from './web-reply.mjs';

if (process.argv.length !== 3) {
  console.error('Usage: node tests/compat/worker-upgrade.mjs /path/to/old-checkout');
  process.exit(2);
}

const oldCheckout = await realpath(resolve(process.argv[2]));
const currentCheckout = fileURLToPath(new URL('../../', import.meta.url));
const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { Miniflare } = requireWorkers('miniflare');
const relayEntry = 'relink-relay/live/index.js';
const connectEntry = 'instagent-connect/worker.js';
for (const root of [oldCheckout, currentCheckout]) {
  await Promise.all([relayEntry, connectEntry].map(entry => access(join(root, entry))));
}

const connect = connectScenario();
const person = personScenario();
const talk = talkScenario();
const webReply = webReplyScenario();
const browserFixture = 'tests/compat/disconnected-browser.mjs';
const browserSource = await readFile(join(currentCheckout, browserFixture), 'utf8');
const storage = await mkdtemp(join(tmpdir(), 'intercontext-worker-upgrade-'));

// The probe calls the same service entrypoint and named Durable Objects as deployed callers.
const client = {
  name: 'probe',
  serviceBindings: { CONNECT: { name: 'connect', entrypoint: 'Connect' } },
  durableObjects: { PERSON: { className: 'PersonAgent', scriptName: 'relay', useSQLite: true } },
  script: `export default {
    async fetch(req, env) {
      const [method, ...args] = await req.json();
      if (new URL(req.url).pathname === '/connect') {
        return Response.json({ value: await env.CONNECT[method](...args) });
      }
      const handle = args.shift();
      const stub = env.PERSON.get(env.PERSON.idFromName(handle));
      return Response.json({ value: await stub[method](...args) });
    }
  };`,
};

function worker(root, entry, options) {
  const scriptPath = join(root, entry);
  return {
    scriptPath, modulesRoot: root,
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    ...options,
  };
}

async function phase(stage, root) {
  let calendarReads = 0;
  const unexpected = [];
  function rejectOutbound(request) {
    unexpected.push(new URL(request.url).hostname);
    return new Response('Unexpected outbound request', { status: 503 });
  }
  const workers = [
    client,
    worker(root, browserFixture, {
      // Use the same browser fixture in each phase. Its imports resolve to that phase's Relay.
      script: browserSource, modulesRoot: root,
      name: 'relay', routes: ['relay.and.bot/*'], kvNamespaces: ['RL'],
      durableObjects: {
        PERSON: { className: 'PersonAgent', useSQLite: true },
        CONTACT: { className: 'ContactThread', useSQLite: true },
        IDENTITY: { className: 'IdentityRegistry', useSQLite: true },
      },
    }),
    worker(root, connectEntry, {
      name: 'connect', durableObjects: { VAULT: { className: 'Vault', useSQLite: true } },
      // The same synthetic key lets each version open the other version's sealed records.
      bindings: { VAULT_KEY: Buffer.alloc(32, 7).toString('base64'), ORIGIN: 'https://connect.test' },
      outboundService(request) {
        if (request.url !== connect.calendarUrl) return rejectOutbound(request);
        calendarReads++;
        return connect.calendarResponse(stage);
      },
    }),
  ];
  const runtime = new Miniflare({
    durableObjectsPersist: storage,
    kvPersist: join(storage, 'kv'),
    workers: workers.map(w => ({
      modules: true, compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', outboundService: rejectOutbound, ...w,
    })),
  });
  try {
    async function rpc(target, method, ...args) {
      const response = await runtime.dispatchFetch('https://probe.test/' + target, {
        method: 'POST', body: JSON.stringify([method, ...args]),
      });
      assert.equal(response.status, 200, stage + ' ' + target + '.' + method);
      return (await response.json()).value;
    }
    await person[stage]((method, ...args) => rpc('person', method, person.handle, ...args));
    if (stage === 'baseline') await talk.seed(await runtime.getKVNamespace('RL', 'relay'));
    await talk[stage](await runtime.getWorker('relay'));
    await webReply[stage](runtime);
    const connectWorker = await runtime.getWorker('connect');
    async function http(url, status = 200, init) {
      const response = await connectWorker.fetch(url, init);
      assert.equal(response.status, status, stage + ' ' + new URL(url).pathname.split('/')[1]);
      return response.text();
    }
    await connect[stage]((method, ...args) => rpc('connect', method, ...args), http);
  } finally {
    await runtime.dispose();
  }
  assert.ok(calendarReads > 0, stage + ' should refresh the synthetic calendar');
  assert.deepEqual(unexpected, [], stage + ' unexpected outbound requests');
  console.log(`PASS ${stage}: PersonAgent, talk poll, disconnected browser and Connect, ${calendarReads} local calendar reads`);
}

try {
  await phase('baseline', oldCheckout);
  await phase('upgrade', currentCheckout);
  await phase('rollback', oldCheckout);
} finally {
  await rm(storage, { recursive: true, force: true });
}
