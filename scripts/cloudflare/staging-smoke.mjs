import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const RELAY = 'https://relink-relay-staging.luckily-app.workers.dev';
const GATEWAY = 'https://aie-origin.and.bot';
// The gateway canonicalizes its origin hostname before forwarding to Join.
const BROWSER_ORIGIN = 'https://aie.and.bot';
const STAGING_COOKIE = 'aie_env=test';

function expect(ok, check) {
  if (!ok) throw new Error('Staging smoke failed: ' + check);
}

// Check the active gateway before following its normal browser routing. Join staging
// has private service bindings and its own R2 bucket, with no workers.dev route.
export async function checkStagingBindings(api) {
  const settings = await api('/workers/scripts/andbot-aie/settings');
  expect(settings.bindings?.some(b => b.type === 'service' && b.name === 'STAGING_JOIN' && b.service === 'andbot-join-staging'), 'gateway staging Join binding');
  const join = await api('/workers/scripts/andbot-join-staging/settings');
  expect(join.bindings?.some(b => b.type === 'r2_bucket' && b.name === 'FILES' && b.bucket_name === 'andbot-join-staging'), 'staging draft storage');
  const draft = join.bindings?.find(b => b.type === 'durable_object_namespace' && b.name === 'DRAFT');
  expect(draft?.class_name === 'Draft' && (!draft.script_name || draft.script_name === 'andbot-join-staging'), 'staging draft object');
}

export async function runStagingSmoke({ fetchImpl = fetch, wait = delay } = {}) {
  async function request(check, url, options, status = 200) {
    let response;
    try {
      response = await fetchImpl(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12_000) });
    } catch {
      throw new Error('Staging smoke failed: ' + check + ' request');
    }
    const accepted = Array.isArray(status) ? status : [status];
    expect(accepted.includes(response.status), check + ' (HTTP ' + response.status + ')');
    return response;
  }
  async function json(check, url, options, status) {
    const response = await request(check, url, options, status);
    return response.json().catch(() => { throw new Error('Staging smoke failed: ' + check + ' JSON'); });
  }

  // Check both staging identity and its anonymous-access boundary. These two
  // reads cannot create a session or start a provider connection.
  const denied = await json('Relay staging boundary', RELAY + '/identity/session', {}, 403);
  expect(denied.error === 'test_only', 'Relay environment');
  const status = await json('Relay staging status', RELAY + '/dingtalk/status', {});
  expect(status.staging === true && status.connected === false, 'Relay staging status');

  const review = await request('Join staging routing', GATEWAY + '/review?env=test', {});
  expect(review.headers.getSetCookie().some(cookie => cookie.split(';')[0] === STAGING_COOKIE), 'Join staging cookie');
  await review.body?.cancel();
  const headers = { cookie: STAGING_COOKIE, origin: BROWSER_ORIGIN };
  const api = GATEWAY + '/join/api/draft';
  const run = randomUUID();
  const post = (h, body, op) => ({ method: 'POST', headers: { ...h, 'content-type': 'application/json', 'x-operation-id': op }, body: JSON.stringify(body) });
  const create = post(headers, { name: 'CI staging fixture', node: 'ci-release-smoke', lang: 'en' }, run);
  // Recover an already allocated draft if its creation receipt was lost. Use
  // exactly the same operation ID so the retry cannot allocate another draft.
  let draft;
  try { draft = await json('create draft', api, create); }
  catch { draft = await json('recover draft creation', api, create); }
  expect(/^[a-f0-9]{16}$/.test(draft?.id) && /^[a-f0-9]{32}$/.test(draft?.token), 'draft credentials');
  const url = api + '/' + draft.id;
  const owner = { ...headers, 'x-join-token': draft.token };
  const content = 'Synthetic staging material ' + run;
  const path = 'fixture.md';
  try {
    const before = await json('owner draft', url, { headers: owner });
    expect(before.meta?.node === 'ci-release-smoke' && before.phase === 'collecting' && before.items?.length === 0, 'new private draft');
    const batch = await json('reserve upload', url + '/batch', post(owner, { files: [{ path, type: 'text/markdown', size: Buffer.byteLength(content), clientId: run }] }, randomUUID()));
    const file = batch.files?.[0];
    expect(batch.files?.length === 1 && file.path === path && typeof file.uploadId === 'string' && typeof batch.batchId === 'string', 'upload reservation');
    const params = new URLSearchParams({ batchId: batch.batchId, uploadId: file.uploadId, path });
    const upload = { method: 'PUT', headers: { ...owner, 'content-type': 'text/markdown', 'x-operation-id': file.uploadId }, body: content };
    const first = await json('file upload', url + '/file?' + params, upload);
    const replay = await json('repeated upload', url + '/file?' + params, upload);
    expect(first.iid && first.iid === replay.iid && first.uploadId === file.uploadId && replay.uploadId === file.uploadId, 'same upload receipt');

    const outsider = { ...headers, 'x-join-token': randomUUID().replaceAll('-', '') };
    const guest = await json('anonymous draft', url + '/docs', { headers }, 403);
    expect(guest.error === 'forbidden' && !guest.docs, 'anonymous material denied');
    const foreign = await json('foreign token', url + '/docs', { headers: outsider }, 403);
    expect(foreign.error === 'forbidden' && !foreign.docs, 'private material denied');
    for (let i = 0; i < 25; i++) {
      const state = await json('uploaded item', url, { headers: owner });
      expect(state.items?.length === 1 && state.items[0].iid === first.iid, 'one item after replay');
      if (state.phase === 'ready') break;
      expect(state.phase === 'processing' && i < 24, 'file processing');
      await wait(1200);
    }
    const stored = await json('read material', url + '/docs', { headers: owner });
    expect(stored.docs?.length === 1 && stored.docs[0].id === first.iid && stored.docs[0].text?.trim() === content, 'persisted document content');
  } finally {
    // The token belongs only to the fresh draft created above. No bot is built,
    // no events or messaging methods are called, and no existing draft is touched.
    const wiped = await json('remove fixture', url, { method: 'DELETE', headers: { ...owner, 'x-operation-id': randomUUID() } });
    expect(wiped.ok && wiped.state?.phase === 'deleted' && wiped.state.items?.length === 0, 'fixture deletion');
    // Draft finalization may have already revoked the token. Otherwise its
    // read-back must show the tombstone, with no materials remaining.
    const cleaned = await request('verify fixture deletion', url, { headers: owner }, [200, 403]);
    const state = await cleaned.json().catch(() => null);
    expect((cleaned.status === 200 && state?.phase === 'deleted' && state.items?.length === 0)
      || (cleaned.status === 403 && state?.error === 'forbidden'), 'verify fixture deletion');
  }
}
