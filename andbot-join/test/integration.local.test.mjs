import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startReader } from '../../scripts/standalone/reader.mjs';

const direct = process.env.JOIN_TEST_WORKER === '1';
const origin = direct ? 'http://127.0.0.1' : process.env.JOIN_TEST_ORIGIN;
if (origin && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname)) throw new Error('Integration tests require the isolated local development Worker');
let request = fetch, viaBinding, relayFetch;
if (direct) {
  let runtime;
  before(async () => {
    const { startDirectWorker } = await import('./support/direct-worker.mjs');
    runtime = await startDirectWorker();
    request = runtime.fetch;
    viaBinding = runtime.fetchViaBinding;
    relayFetch = runtime.fetchRelay;
  });
  after(() => runtime?.close());
}
const localTest = (name, fn) => test(name, { skip: !origin, timeout: 45000 }, fn);
const id = () => randomUUID();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function call(path, { draft, method = 'GET', body, operationId, revision, raw, headers: extraHeaders } = {}) {
  const headers = { 'x-reader-key': 'local-fixture-only', ...extraHeaders };
  if (draft) headers['x-join-token'] = draft.token;
  if (operationId) headers['x-operation-id'] = operationId;
  if (revision !== undefined) headers['x-draft-revision'] = String(revision);
  if (!raw && body !== undefined) headers['content-type'] = 'application/json';
  const response = await request(new URL(path, origin), { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const data = await response.json();
  return { status: response.status, data };
}
if (direct) localTest('crawl merge requires the operator key and acceptance or explicit force', async () => {
  const url = new URL('/join/api/crawl/merge', origin);
  const post = (key, body) => request(url, { method: 'POST', headers: { 'x-relay-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const body = { handle: 'fixture-crawl', person_id: 'aabcdef' };
  assert.equal((await post('wrong-key', body)).status, 403);
  assert.equal((await post('local-fixture-only', { ...body, person_id: 'invalid' })).status, 400);
  const response = await post('local-fixture-only', body);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { skipped: 'no_material', pending: 1, forced: false });
  const unaccepted = { handle: 'fixture-crawl-force', person_id: 'p19' };
  const denied = await post('local-fixture-only', unaccepted);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { skipped: 'not_accepted', forced: false });
  const forced = await post('local-fixture-only', { ...unaccepted, force: true });
  assert.equal(forced.status, 200);
  assert.deepEqual(await forced.json(), { skipped: 'no_material', forced: true });
  const prod = await request(new URL(url.pathname, 'https://prod.join.example.test'), {
    method: 'POST', headers: { 'x-relay-key': 'local-fixture-only', 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal(prod.status, 404);
  assert.deepEqual(await prod.json(), { error: 'crawl_unavailable' });
});

if (direct) localTest('workers.dev exposes only authenticated reader status and crawl routes, while the site binding can serve review', async () => {
  const publicOrigin = 'https://join-fixture.example.workers.dev';
  const publicFetch = (path, options) => request(new URL(path, publicOrigin), options);
  const headers = { 'x-reader-key': 'local-fixture-only', 'x-relay-key': 'local-fixture-only' };
  for (const path of ['/', '/join/review', '/join/review.mjs', '/join/api/draft', '/join/api/reader/next', '/join/api/reader/status/extra', '/join/api/crawlish/run']) {
    const response = await publicFetch(path, { headers });
    assert.equal(response.status, 404, path + ' ' + (await response.text()).slice(0, 160));
  }
  for (const path of ['/join/api/reader/status', '/join/api/crawl/status?run_id=fixture-run']) {
    assert.equal((await publicFetch(path)).status, 403);
    assert.equal((await publicFetch(path, { headers })).status, 200);
  }
  const merge = '/join/api/crawl/merge';
  assert.equal((await publicFetch(merge, { headers: { 'x-relay-key': headers['x-relay-key'] } })).status, 403);
  assert.equal((await publicFetch(merge, { headers: { 'x-reader-key': headers['x-reader-key'] } })).status, 403);
  const review = await viaBinding(new URL('https://www.neu.rip/join/review'));
  assert.equal(review.status, 200);
  assert.match(review.headers.get('content-type'), /text\/html/);
  assert.equal((await viaBinding(new URL('https://www.neu.rip/join/review.mjs'))).status, 200);
});

if (direct) localTest('a fresh Web Chat review build verifies only its original browser and can approve another browser', async () => {
  const web = (path, body, cookie = '') => request(new URL(`/api/identity/${path}`, origin), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { origin, cookie, 'content-type': 'application/json', 'x-andbot-request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const cookieOf = (response) => response.headers.get('set-cookie')?.split(';', 1)[0];
  const original = await web('session', {}), originalCookie = cookieOf(original);
  const other = await web('session', {}), otherCookie = cookieOf(other);
  const { contact, id: originalId } = (await original.json()).principal;
  const handle = 'fixture-web-enrollment';
  const chat = (path, options = {}) => call(`/join/api/im/${path}`, {
    method: 'POST', headers: { 'x-claim-key': 'local-fixture-only' },
    body: { contact, channel: 'web', node: 'neurips-2026', lang: 'en', webEnrollment: true, ...options },
  });
  assert.equal((await call('/join/api/web-enrollment-proof', { method: 'POST', body: { contact } })).status, 403);
  const text = await chat('text', { name: 'Enrollment fixture', text: 'I am writing a fictional browser enrollment test. This is synthetic material.' });
  assert.equal(text.status, 200, JSON.stringify(text.data));
  const { data: review } = await chat('review');
  const token = new URL(review.url).hash.split('.')[1];
  const reviewPath = `/join/api/draft/${review.draft}/review`;
  const reviewGet = () => call(reviewPath, { draft: { token } });
  assert.equal((await reviewGet()).status, 200);
  assert.deepEqual(await (await web('restore-web', undefined, originalCookie)).json(), { ok: true, eligible: false });
  assert.equal((await web('restore-web', {}, originalCookie)).status, 403, 'a draft alone is not proof');
  const confirmed = await call(reviewPath, { method: 'POST', draft: { token }, body: { handle, name: 'Enrollment fixture' } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  let build;
  for (let i = 0; i < 140; i++) {
    ({ data: { build } } = await reviewGet());
    if (build?.state === 'done' || build?.state === 'warnings' || build?.state === 'failed') break;
    await sleep(120);
  }
  assert.ok(['done', 'warnings'].includes(build?.state), JSON.stringify(build));
  const relayUrl = (path) => new URL(path, 'https://relay');
  const cardResponse = await relayFetch(relayUrl(`/a/${handle}/card`));
  assert.equal(cardResponse.status, 200);
  assert.deepEqual((await cardResponse.json())['x-andbot'], { handle }, 'build verification stays off public cards');
  const opsHeaders = { 'x-relay-key': 'local-fixture-only' };
  const opsCard = await relayFetch(relayUrl(`/a/${handle}/card`), { headers: opsHeaders });
  assert.equal(opsCard.status, 200);
  assert.deepEqual((await opsCard.json())['x-andbot'], { handle }, 'the legacy admin card remains unchanged');
  const provenanceUrl = relayUrl(`/admin/agent/${handle}/build-provenance`);
  assert.equal((await relayFetch(provenanceUrl)).status, 401);
  const proofResponse = await relayFetch(provenanceUrl, { headers: opsHeaders });
  assert.equal(proofResponse.status, 200);
  assert.equal(proofResponse.headers.get('cache-control'), 'no-store');
  const storedProof = await proofResponse.json();
  assert.deepEqual(Object.keys(storedProof).sort(), ['handle', 'operationId', 'optIn']);
  assert.equal(storedProof.handle, handle);
  assert.match(storedProof.optIn, /^self-submitted in chat \(web\);/);
  assert.equal((await web('restore', { draftId: review.draft, token }, otherCookie)).status, 403, 'the review token is still not an identity proof');
  assert.equal((await web('restore-web', { contact, handle }, otherCookie)).status, 400);
  assert.deepEqual(await (await web('restore-web', undefined, otherCookie)).json(), { ok: true, eligible: false });
  assert.equal((await web('restore-web', {}, otherCookie)).status, 403);
  assert.deepEqual(await (await web('restore-web', undefined, originalCookie)).json(), { ok: true, eligible: true });
  assert.equal((await (await web('session', undefined, originalCookie)).json()).principal.handle, null);
  const attempts = await Promise.all([web('restore-web', {}, originalCookie), web('restore-web', {}, originalCookie)]);
  assert.equal(attempts.filter((response) => response.status === 200).length, 1);
  const verified = attempts.find((response) => response.ok), verifiedCookie = cookieOf(verified);
  assert.ok(verifiedCookie && verifiedCookie !== originalCookie);
  assert.equal((await web('session', undefined, originalCookie)).status, 401);
  const session = (await (await web('session', undefined, verifiedCookie)).json()).principal;
  assert.equal(session.id, originalId);
  assert.equal(session.handle, handle);
  assert.deepEqual(await (await web('restore-web', undefined, verifiedCookie)).json(), { ok: true, eligible: false });
  const { code } = await (await web('begin', {}, otherCookie)).json();
  assert.equal((await web('preview', { code }, verifiedCookie)).status, 200);
  assert.equal((await web('confirm', { code }, verifiedCookie)).status, 200);
  assert.equal((await (await web('session', undefined, otherCookie)).json()).principal.handle, handle);
});

if (direct) localTest('accepted adoption imports the first source and exposes later material only through owner review', async () => {
  const adopt = (body) => request(new URL('/join/api/adopt', origin), { method: 'POST',
    headers: { 'x-adopt-key': 'local-adopt-fixture-only', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const handle = 'fixture-crawl-live', node = 'neurips-2026';
  const adopted = await adopt({ handle, node });
  assert.equal(adopted.status, 200);
  const { draft, token } = await adopted.json();
  assert.equal((await call('/__local/crawl')).data, null);
  const response = await adopt({ handle, node, person_id: 'p17', merge_only: true });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { queued: true });
  for (const body of [{ handle: 'fixture-second-handle', person_id: 'p17' }, { handle, person_id: 'p18' }]) {
    const conflict = await adopt({ ...body, node, merge_only: true });
    assert.equal(conflict.status, 409);
    assert.deepEqual(await conflict.json(), { error: 'person_conflict' });
  }
  let written;
  for (let i = 0; i < 20 && !written; i++) {
    await sleep(100);
    written = (await call('/__local/crawl')).data;
  }
  assert.equal(written?.sources[0].id, 'abcdef0123456789');
  assert.equal(written.sources[0].origin, 'prebuilt');
  assert.equal(written.sources[0].text, '# Fixture\n\nThis text comes from the local crawl bucket.\n');

  const review = `/join/api/draft/${draft}/review`, path = `/join/api/draft/${draft}/crawl-candidates`;
  assert.equal((await call(review)).status, 403);
  const owner = { token };
  const read = await call(review, { draft: owner });
  assert.equal(read.status, 200);
  const [candidate] = read.data.crawl_candidates;
  assert.equal(read.data.crawl_candidates.length, 1);
  assert.equal(candidate.id, 'text:0123456789abcdef');
  assert.equal(Object.hasOwn(candidate, 'text_ref'), false);
  const body = { id: candidate.id, sha256: candidate.sha256, decision: 'add' };
  assert.equal((await call(path, { method: 'POST', body })).status, 403);
  assert.deepEqual((await call('/__local/crawl')).data, written);
  assert.deepEqual(await call(path, { draft: owner, method: 'POST', body }), { status: 200, data: { ok: true } });
  const added = (await call('/__local/crawl')).data;
  assert.equal(added.confirmed, true);
  assert.equal(added.sources[0].id, '0123456789abcdef');
  assert.equal(added.sources[0].origin, 'prebuilt');
  assert.equal((await call(review, { draft: owner })).data.crawl_candidates, undefined);

  const replay = await request(new URL('/join/api/crawl/merge', origin), { method: 'POST',
    headers: { 'x-relay-key': 'local-fixture-only', 'content-type': 'application/json' },
    body: JSON.stringify({ handle, person_id: 'p17', reset_progress: true }) });
  assert.equal(replay.status, 200);
  assert.equal((await call('/__local/crawl')).data.sources[0].id, 'abcdef0123456789');
  assert.equal((await call(review, { draft: owner })).data.crawl_candidates, undefined);
});

const draftPath = (draft, suffix = '') => `/join/api/draft/${draft.id}${suffix}`;
async function create(name = 'Local regression') {
  const result = await call('/join/api/draft', { method: 'POST', operationId: id(), body: { name, lang: 'zh' } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.ok(result.data.id && result.data.token);
  return result.data;
}
async function state(draft) {
  const result = await call(draftPath(draft), { draft });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}
async function until(draft, condition, timeout = 20000) {
  const end = Date.now() + timeout;
  let current;
  while (Date.now() < end) {
    current = await state(draft);
    if (condition(current)) return current;
    await sleep(200);
  }
  assert.fail(`Timed out waiting for draft state: ${JSON.stringify(current)}`);
}
async function readyText(draft) {
  const result = await call(draftPath(draft, '/text'), { draft, method: 'POST', operationId: id(), body: { text: 'A genuine local draft material for regression tests.' } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return until(draft, (s) => s.phase === 'ready');
}
async function fault(kind, times = 1) {
  const result = await call('/__local/fault', { method: 'POST', body: { kind, times } });
  assert.equal(result.status, 200);
}
async function batch(draft, files) {
  const result = await call(draftPath(draft, '/batch'), { draft, method: 'POST', operationId: id(), body: { files } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.files.length, files.length);
  return result.data;
}
const put = (draft, b, f, content) => call(draftPath(draft, `/file?batchId=${encodeURIComponent(b.batchId)}&uploadId=${encodeURIComponent(f.uploadId)}&path=${encodeURIComponent(f.path)}`), { draft, method: 'PUT', body: content, raw: true, operationId: f.uploadId });

test('real workerd: crawl queue and progress persist through the staging-shaped bindings', { skip: !direct, timeout: 45000 }, async () => {
  const run_id = 'local-crawl';
  const added = await call('/join/api/crawl/enqueue', { method: 'POST', body: { run_id, person_ids: ['aabcdef', 'p1'] } });
  assert.deepEqual(added, { status: 200, data: { queued: 8, pending: 8 } });
  const round = await call('/join/api/crawl/run', { method: 'POST' });
  assert.deepEqual(round, { status: 200, data: { processed: 8, failed: 0, pending: 0 } });
  const { status, data } = await call(`/join/api/crawl/status?run_id=${run_id}`);
  assert.equal(status, 200);
  assert.equal(data.pending, 0);
  assert.deepEqual(data.results.map((row) => row.platform), ['bluesky', 'github', 'homepage', 'huggingface']);
  assert.ok(data.results.every((row) => row.count === 2 && row.state === 'skipped' && row.reason === 'no_source'));
});

localTest('the standalone timer drains a real exhausted reader job and reports the failure on its draft', async () => {
  const draft = await create();
  const result = await call(draftPath(draft, '/links'), { draft, method: 'POST', operationId: id(), body: { links: ['https://waiting.example.test/exhausted'] } });
  assert.equal(result.status, 200);
  await until(draft, s => s.items[0]?.status === 'waiting');
  const queued = (await call('/join/api/reader/status')).data.queued;
  const stop = startReader(origin, 'local-fixture-only', { request, interval: 20 });
  try {
    await until(draft, s => s.items[0]?.status === 'error');
    assert.equal((await call('/join/api/reader/status')).data.queued, queued - 1);
  } finally { stop(); }
});

localTest('real workerd: a legacy reader job survives a failed skip and a lost acknowledgement', async () => {
  const draft = await create();
  const queueSize = async () => (await call('/join/api/reader/status')).data.queued;
  const initial = await queueSize();
  const added = await call(draftPath(draft, '/links'), { draft, method: 'POST', operationId: id(), body: { links: ['https://waiting.example.test/legacy-linkedin'] } });
  assert.equal(added.status, 200);
  await until(draft, s => s.items[0]?.status === 'waiting');
  const poll = async () => {
    const r = await call('/join/api/reader/next', { method: 'POST', body: { local: true, sites: ['linkedin'] } });
    assert.equal(r.status, 200);
    assert.equal(r.data.job, null);
  };
  await fault('reader-skip-before-save');
  await poll();
  assert.equal(await queueSize(), initial + 1);
  assert.equal((await state(draft)).items[0].status, 'waiting');
  await fault('reader-skip-after-save');
  await poll();
  assert.equal(await queueSize(), initial + 1);
  assert.equal((await state(draft)).items[0].status, 'skipped');
  await poll();
  assert.equal(await queueSize(), initial);
  assert.equal((await state(draft)).items[0].status, 'skipped');
});

localTest('real workerd: optional name falls back safely when the local model fixture cannot choose a name', async () => {
  const draft = await create(''); await readyText(draft);
  const handle = 'optional-' + id().slice(0, 8), operationId = id();
  const first = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId, body: { handle } });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.state.meta.name, handle); assert.equal(first.data.state.meta.nameSource, 'handle');
  const again = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId, body: { handle } });
  assert.equal(again.data.code, first.data.code); assert.equal((await state(draft)).meta.name, handle);
});

localTest('real workerd: creation request can be replayed without allocating a second draft', async () => {
  const operationId = id(), options = { method: 'POST', operationId, body: { name: 'Idempotent creation', lang: 'zh' } };
  const [a, b] = await Promise.all([call('/join/api/draft', options), call('/join/api/draft', options)]);
  assert.equal(a.status, 200, JSON.stringify(a)); assert.equal(b.status, 200, JSON.stringify(b));
  assert.equal(a.data.id, b.data.id); assert.equal(a.data.token, b.data.token);
});

localTest('real workerd: duplicate text is idempotent, new submissions are blocked while serial reading', async () => {
  const draft = await create(), operationId = id();
  const options = { draft, method: 'POST', operationId, body: { text: 'A sample that must appear exactly once.' } };
  const [a, b] = await Promise.all([call(draftPath(draft, '/text'), options), call(draftPath(draft, '/text'), options)]);
  assert.ok([200, 202].includes(a.status), JSON.stringify(a));
  assert.ok([200, 202].includes(b.status), JSON.stringify(b));
  const busy = await call(draftPath(draft, '/text'), { ...options, operationId: id(), body: { text: 'Must not be accepted while reading.' } });
  assert.equal(busy.status, 409, JSON.stringify(busy));
  const current = await until(draft, s => s.phase === 'ready');
  assert.equal(current.items.length, 1);
  assert.equal(current.capabilities.readConcurrency, 1);
  assert.equal(current.allowedActions.submit, true);
});

localTest('real workerd/R2: concurrent same-basename uploads keep independent original contents', async () => {
  const draft = await create();
  const contents = ['FIRST unique original body', 'SECOND unique original body', 'THIRD unique original body'];
  const files = contents.map((content, i) => ({ clientId: id(), path: `folder-${i}/resume.md`, size: Buffer.byteLength(content), type: 'text/markdown' }));
  const b = await batch(draft, files);
  assert.equal(new Set(b.files.map(f => f.uploadId)).size, 3);
  const uploaded = await Promise.all(b.files.map((f, i) => put(draft, b, f, contents[i])));
  uploaded.forEach(r => assert.equal(r.status, 200, JSON.stringify(r)));
  const current = await until(draft, s => s.phase === 'ready');
  assert.equal(current.items.length, 3);
  for (let i = 0; i < files.length; i++) {
    const item = current.items.find(item => item.path === files[i].path);
    assert.equal(item.status, 'done');
    assert.ok(item.preview.includes(contents[i]), JSON.stringify(item));
    const original = await call(`/__local/file?draft=${draft.id}&iid=${item.iid}`);
    assert.equal(original.data.text, contents[i]);
  }
  const removed = await call(draftPath(draft, `/item/${current.items[0].iid}`), { draft, method: 'DELETE', operationId: id() });
  assert.equal(removed.status, 200);
  const remaining = await state(draft);
  assert.equal(remaining.items.length, 2);
  assert.ok(remaining.items.every(item => item.status === 'done'));
  for (const item of remaining.items) {
    const original = await call(`/__local/file?draft=${draft.id}&iid=${item.iid}`);
    assert.equal(original.data.text, contents[files.findIndex(file => file.path === item.path)]);
  }
});

// 11-30, the user: "上下文节点，「已经读到的」模块中如果获取到的是图片，需要在后面加个预览"
localTest('real workerd/R2: an uploaded picture is marked on the review and served only to its review token, as a picture', async () => {
  const draft = await create();
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
  const note = 'not a picture';
  const files = [{ clientId: id(), path: 'IMG_0001.PNG', size: png.length, type: 'image/png' }, { clientId: id(), path: 'notes.md', size: Buffer.byteLength(note), type: 'text/markdown' }];
  const b = await batch(draft, files);
  for (const [i, body] of [png, note].entries()) assert.equal((await put(draft, b, b.files[i], body)).status, 200);
  const review = await call(draftPath(draft, '/review'), { draft });
  assert.equal(review.status, 200, JSON.stringify(review.data));
  const pic = review.data.docs.find(x => x.label === 'IMG_0001.PNG'), text = review.data.docs.find(x => x.label === 'notes.md');
  assert.equal(pic.image, true); assert.equal(text.image, undefined);
  const get = (iid, token = draft.token) => request(new URL(draftPath(draft, `/doc/${iid}/picture`), origin), { headers: token ? { 'x-join-token': token } : {} });
  const got = await get(pic.id);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), png);
  assert.equal((await get(pic.id, '')).status, 403, 'no token, no picture');
  assert.equal((await get(pic.id, 'f'.repeat(32))).status, 403, 'another token, no picture');
  assert.equal((await get(text.id)).status, 404, 'a document that is not a picture is not served');
});

localTest('real workerd/R2: a converted material keeps the source body without converter metadata', async () => {
  const draft = await create();
  const content = 'This synthetic document contains a personal material sample for the reader.';
  const file = { clientId: id(), path: 'material.fixture', size: Buffer.byteLength(content), type: 'application/octet-stream' };
  const reservation = await batch(draft, [file]);
  const upload = await put(draft, reservation, reservation.files[0], content);
  assert.equal(upload.status, 200, JSON.stringify(upload));
  const { items } = await until(draft, value => value.phase === 'ready');
  assert.equal(items[0].status, 'done');
  assert.equal(items[0].preview, content);
  assert.equal(items[0].chars, content.length);
});

localTest('real workerd: waiting can be replaced within the current batch while another item still waits', async () => {
  const draft = await create();
  const added = await call(draftPath(draft, '/links'), { draft, method: 'POST', operationId: id(), body: { links: ['https://waiting.example.test/a', 'https://waiting.example.test/b'] } });
  assert.equal(added.status, 200, JSON.stringify(added));
  const waiting = await until(draft, s => s.items.length === 2 && s.items.every(item => item.status === 'waiting'));
  assert.equal(waiting.allowedActions.submit, false);
  assert.equal(waiting.allowedActions.confirm, false);
  const result = await call(draftPath(draft, `/item/${waiting.items[0].iid}/replace`), { draft, method: 'POST', operationId: id(), body: { text: 'Manually supplied replacement material.' } });
  assert.equal(result.status, 200, JSON.stringify(result));
  const after = await until(draft, s => s.items.some(item => item.status === 'done'));
  const pending = after.items.find(item => item.status === 'waiting');
  assert.ok(pending);
  const cancel = await call(draftPath(draft, `/item/${pending.iid}/cancel`), { draft, method: 'POST', operationId: id(), body: {} });
  assert.equal(cancel.status, 200, JSON.stringify(cancel));
  await until(draft, s => s.phase === 'ready');
});

localTest('real workerd: input rejection has a failure HTTP status and creates no material', async () => {
  const draft = await create();
  const result = await call(draftPath(draft, '/text'), { draft, method: 'POST', operationId: id(), body: { text: 'x'.repeat(200001) } });
  assert.ok(result.status >= 400, JSON.stringify(result));
  assert.equal(result.data.error, 'too_long');
  assert.equal((await state(draft)).items.length, 0);
});

if (direct) localTest('acceptance binds to the authenticated Draft and imports when the new bot finishes building', async () => {
  const made = await call('/join/api/draft', { method: 'POST', operationId: id(), body: { name: 'New crawl fixture', node: 'neurips-2026' },
    headers: { 'x-adopt-key': 'local-adopt-fixture-only', 'x-join-invitee': 'p18' } });
  assert.equal(made.status, 200);
  const draft = made.data;
  const attach = (token, person_id = 'p18') => request(new URL('/join/api/adopt', origin), { method: 'POST',
    headers: { 'x-adopt-key': 'local-adopt-fixture-only', 'x-join-token': token, 'content-type': 'application/json' },
    body: JSON.stringify({ draft: draft.id, person_id, merge_only: true }) });
  assert.equal((await attach('0'.repeat(32))).status, 403);
  assert.equal((await attach(draft.token, 'p17')).status, 403);
  assert.equal((await attach(draft.token)).status, 202);
  assert.equal((await call('/__local/crawl?kind=new')).data, null);
  await readyText(draft);
  const confirmed = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId: id(), body: { handle: 'fixture-crawl-new' } });
  assert.equal(confirmed.status, 200);
  assert.equal((await call('/__local/claim', { method: 'POST', body: { code: confirmed.data.code } })).status, 200);
  await until(draft, s => ['completed', 'completed_with_warnings'].includes(s.phase));
  let written;
  for (let i = 0; i < 20 && !written; i++) {
    await sleep(100);
    written = (await call('/__local/crawl?kind=new')).data;
  }
  assert.equal(written?.sources[0].id, '1111111111111111');
});

localTest('real workerd: confirmation is stable across retries and freezes materials through construction', async () => {
  const draft = await create(); await readyText(draft);
  const handle = `local-${id().replaceAll('-', '').slice(0, 12)}`;
  const confirm = () => call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId: id(), body: { handle } });
  const [a, b] = await Promise.all([confirm(), confirm()]);
  assert.equal(a.status, 200, JSON.stringify(a)); assert.equal(b.status, 200, JSON.stringify(b));
  assert.equal(a.data.code, b.data.code);
  const current = await state(draft);
  assert.equal(current.phase, 'confirming'); assert.equal(current.meta.confirm.code, a.data.code);
  const conflict = await call(draftPath(draft, '/text'), { draft, method: 'POST', operationId: id(), body: { text: 'Cannot change the confirmed snapshot.' } });
  assert.equal(conflict.status, 409);
  const claim = await call('/__local/claim', { method: 'POST', body: { code: a.data.code } });
  assert.equal(claim.status, 200, JSON.stringify(claim));
  const locked = await call(draftPath(draft, '/text'), { draft, method: 'POST', operationId: id(), body: { text: 'Cannot add while building.' } });
  assert.equal(locked.status, 409);
  const done = await until(draft, s => ['completed', 'completed_with_warnings'].includes(s.phase));
  assert.equal(done.allowedActions.submit, false);
  assert.equal(done.allowedActions.confirm, false);
  assert.ok(done.items.every(item => !['queued', 'reading', 'waiting', 'uploading'].includes(item.status)));
});

localTest('real workerd: a failed upload can retry the reserved ID without duplicate materials', async (t) => {
  let stage = 'create draft and reserve ID';
  t.after(() => t.diagnostic('Upload recovery stage: ' + stage));
  const draft = await create(), content = 'A file that fails once and succeeds on retry.';
  const b = await batch(draft, [{ clientId: id(), path: 'retry.md', size: Buffer.byteLength(content), type: 'text/markdown' }]);
  stage = 'inject storage failure';
  await fault('upload');
  const failed = await put(draft, b, b.files[0], content);
  assert.equal(failed.status, 503);
  assert.equal(failed.data.error, 'upload_failed');
  const [item] = failed.data.state.items;
  assert.equal(item.uploadId, b.files[0].uploadId);
  assert.equal(item.uploadState, 'failed');
  stage = 'retry the reserved upload';
  const retried = await put(draft, b, b.files[0], content); assert.equal(retried.status, 200, JSON.stringify(retried));
  stage = 'wait for material to be ready';
  const done = await until(draft, s => s.phase === 'ready');
  assert.equal(done.items.length, 1); assert.equal(done.items[0].status, 'done');
  assert.equal(done.items[0].iid, item.iid);
  stage = 'replay committed upload';
  const repeated = await put(draft, b, b.files[0], content); assert.equal(repeated.status, 200, JSON.stringify(repeated));
  stage = 'read state immediately after replay';
  assert.equal((await state(draft)).items.length, 1);
  stage = 'verified';
});

localTest('real workerd/R2: cancelling an in-flight upload rejects its late commit and cleans its object', async () => {
  const draft = await create(), content = 'This late upload must not resurrect the cancelled material.';
  const b = await batch(draft, [{ clientId: id(), path: 'late.md', size: Buffer.byteLength(content), type: 'text/markdown' }]);
  const reserved = await state(draft);
  assert.equal(reserved.items.length, 1);
  await fault('slow-upload');
  const uploading = put(draft, b, b.files[0], content);
  await sleep(200);
  const cancelled = await call(draftPath(draft, `/item/${reserved.items[0].iid}/cancel`), { draft, method: 'POST', operationId: id(), body: {} });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled));
  const late = await uploading;
  assert.ok(late.status >= 400, JSON.stringify(late));
  const current = await state(draft);
  assert.ok(current.items.every(item => !['queued', 'uploading', 'reading', 'done'].includes(item.status)));
  let files;
  for (let i = 0; i < 20; i++) {
    files = await call(`/__local/files?draft=${draft.id}`);
    if (!files.data.objects.length) break;
    await sleep(150);
  }
  assert.deepEqual(files.data.objects, []);
});

localTest('real workerd: failed construction resumes its failed steps without reimporting or registering a second bot', async () => {
  const draft = await create(); await readyText(draft);
  const handle = `retry-${id().replaceAll('-', '').slice(0, 12)}`;
  const confirmed = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId: id(), body: { handle } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed));
  // the catalogue step tries twice when the service is down (STEP_RULES), so it fails both
  await fault('build', 2);
  const claim = await call('/__local/claim', { method: 'POST', body: { code: confirmed.data.code } });
  assert.equal(claim.status, 200, JSON.stringify(claim));
  const failed = await until(draft, s => ['failed', 'completed_with_warnings'].includes(s.phase));
  assert.equal(failed.allowedActions.retryBuild, true);
  assert.equal(failed.meta.build.steps.catalog, 'error');
  const retried = await call(draftPath(draft, '/build/retry'), { draft, method: 'POST', operationId: id(), body: {} });
  assert.equal(retried.status, 200, JSON.stringify(retried));
  const done = await until(draft, s => s.phase === 'completed');
  assert.equal(done.meta.build.steps.catalog, 'done');
  const agent = await call(`/__local/agent?handle=${handle}`);
  assert.equal(agent.data.ingestCount, 1);
});

localTest('real relay contract: a lost import response is reconciled from stored build provenance without another PUT', async () => {
  const draft = await create(); await readyText(draft);
  const handle = `lost-${id().replaceAll('-', '').slice(0, 12)}`;
  const confirmed = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId: id(), body: { handle } });
  assert.equal(confirmed.status, 200);
  await fault('ingest-response');
  await call('/__local/claim', { method: 'POST', body: { code: confirmed.data.code } });
  const failed = await until(draft, s => s.phase === 'failed');
  assert.equal(failed.meta.build.uncertain, 'ingest');
  const retried = await call(draftPath(draft, '/build/retry'), { draft, method: 'POST', operationId: id(), body: {} });
  assert.equal(retried.status, 200, JSON.stringify(retried));
  await until(draft, s => s.phase === 'completed');
  assert.equal((await call(`/__local/agent?handle=${handle}`)).data.ingestCount, 1);
});

if (direct) localTest('a completed original Join draft restores its browser through private Relay provenance', async () => {
  const draft = await create(); await readyText(draft);
  const handle = `legacy-${id().replaceAll('-', '').slice(0, 12)}`;
  const confirmed = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId: id(), body: { handle } });
  assert.equal(confirmed.status, 200);
  assert.equal((await call('/__local/claim', { method: 'POST', body: { code: confirmed.data.code } })).status, 200);
  await until(draft, s => s.phase === 'completed');
  const web = (path, body, cookie = '') => request(new URL(`/api/identity/${path}`, origin), {
    method: 'POST', headers: { origin, cookie, 'content-type': 'application/json', 'x-andbot-request': '1' }, body: JSON.stringify(body),
  });
  const session = await web('session', {});
  const cookie = session.headers.get('set-cookie').split(';', 1)[0];
  const proof = { draftId: draft.id, token: draft.token };
  await fault('lookup-old-relay');
  const temporarilyUnavailable = await web('restore', proof, cookie);
  assert.equal(temporarilyUnavailable.status, 503);
  assert.equal(temporarilyUnavailable.headers.get('set-cookie'), null);
  assert.equal((await (await web('session', {}, cookie)).json()).principal.handle, null);
  const restored = await web('restore', proof, cookie);
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).principal.handle, handle);
});

localTest('real relay contract: a missing lookup route/result never authorizes replaying an uncertain import', async () => {
  const draft = await create(); await readyText(draft);
  const handle = `safe-${id().replaceAll('-', '').slice(0, 12)}`;
  const confirmed = await call(draftPath(draft, '/confirm'), { draft, method: 'POST', operationId: id(), body: { handle } });
  assert.equal(confirmed.status, 200);
  await fault('ingest-response');
  await call('/__local/claim', { method: 'POST', body: { code: confirmed.data.code } });
  await until(draft, s => s.phase === 'failed');
  await fault('lookup-missing');
  const retried = await call(draftPath(draft, '/build/retry'), { draft, method: 'POST', operationId: id(), body: {} });
  assert.ok(retried.status >= 400, JSON.stringify(retried));
  assert.equal(retried.data.error, 'build_result_unknown');
  assert.equal((await call(`/__local/agent?handle=${handle}`)).data.ingestCount, 1);
  assert.equal((await state(draft)).phase, 'failed');
});

localTest('real workerd: a lost commit response does not downgrade an already successful upload', async () => {
  const draft = await create(), content = 'The commit succeeded even though its first RPC response was lost.';
  const b = await batch(draft, [{ clientId: id(), path: 'committed.md', size: Buffer.byteLength(content), type: 'text/markdown' }]);
  await fault('finish-response');
  const uploaded = await put(draft, b, b.files[0], content);
  assert.equal(uploaded.status, 200, JSON.stringify(uploaded));
  const done = await until(draft, s => s.phase === 'ready');
  assert.equal(done.items.length, 1); assert.equal(done.items[0].status, 'done');
  const receipt = await call(draftPath(draft, `/operation/${b.files[0].uploadId}`), { draft });
  assert.equal(receipt.data.status, 'done');
  const original = await call(`/__local/file?draft=${draft.id}&iid=${done.items[0].iid}`);
  assert.equal(original.data.text, content);
});
