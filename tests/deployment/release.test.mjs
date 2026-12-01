import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SETTINGS, SupersededRelease, checkPublishEnvironment, checkPublishedVersion, corpusKeys, deploymentArgs, runRelease, selectTargets, wranglerEnvironment, wranglerFailure,
} from '../../scripts/cloudflare/release.mjs';

const COMMIT = 'a'.repeat(40);
const ENV = {
  GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'push', GITHUB_REPOSITORY: SETTINGS.repository,
  GITHUB_SHA: COMMIT, CLOUDFLARE_ACCOUNT_ID: SETTINGS.accountId,
  CLOUDFLARE_API_TOKEN: 'test-only-placeholder', GITHUB_TOKEN: 'test-only-placeholder',
};

async function fixture(t, overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'intercontext-release-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const calls = [];
  const objects = new Map();
  const deployments = new Map();
  let copied = false;
  const metadata = { sha256: 'b'.repeat(64) };
  const dependencies = {
    env: { ...ENV },
    generate({ outputPath, manifestPath }) {
      // Generate uses sync I/O in production; this fixture only needs metadata.
      return metadata;
    },
    verify(options) { calls.push({ kind: 'verify', options }); return metadata; },
    async copy() { copied = true; calls.push({ kind: 'copy' }); },
    async assertMainHead() { calls.push({ kind: 'head' }); },
    async api(path) {
      calls.push({ kind: 'api', path });
      if (path === '/workers/scripts') return SETTINGS.targets.map(({ name }) => ({ id: name }));
      if (path.endsWith('/andbot-aie/settings')) return { bindings: [{ type: 'service', name: 'STAGING_JOIN', service: 'andbot-join-staging' }] };
      if (path.endsWith('/andbot-join-staging/settings')) return { bindings: [
        { type: 'r2_bucket', name: 'FILES', bucket_name: 'andbot-join-staging' },
        { type: 'durable_object_namespace', name: 'DRAFT', class_name: 'Draft' },
      ] };
      if (path.endsWith('/settings')) return { bindings: [] };
      if (path.startsWith('/r2/')) return { name: SETTINGS.corpusBucket };
      const name = path.split('/')[3];
      if (path.includes('/versions/')) return { id: `version-${deployments.get(name) || 0}`, annotations: { 'workers/tag': COMMIT.slice(0, 12), 'workers/message': `GitHub ${SETTINGS.repository}@${COMMIT}` } };
      return { deployments: [{ id: `${name}-${deployments.get(name) || 0}`, versions: [{ version_id: `version-${deployments.get(name) || 0}`, percentage: 100 }] }] };
    },
    async run(args, logFile, authenticated = false) {
      calls.push({ kind: 'run', args, authenticated });
      if (args[0] === 'r2') {
        if (args[2] === 'put') objects.set(args[3], 'fixture');
        if (args[2] === 'get') {
          assert.equal(objects.has(args[3]), true, 'downloads use the exact uploaded versioned key');
          await writeFile(args[args.indexOf('--file') + 1], 'fixture');
        }
      } else if (!args.includes('--dry-run')) {
        const target = SETTINGS.targets.find((entry) => args.includes(join(process.cwd(), entry.config)));
        deployments.set(target.name, (deployments.get(target.name) || 0) + 1);
      }
    },
    async health(target) { calls.push({ kind: 'health', name: target.name }); },
    async smoke() { calls.push({ kind: 'smoke' }); },
    ...overrides,
  };
  return { directory, calls, dependencies, copied: () => copied };
}

test('targets are a fixed ordered allowlist and never the legacy relay config', () => {
  assert.equal(SETTINGS.targets.length, 13);
  // the test environment goes out first from the same commit, and production only if it deployed (11-23, the user: staging and
  // production updated together; production just has fewer simulated attendees)
  const order = SETTINGS.targets.map(({ name }) => name);
  assert.deepEqual(order.slice(0, 2), ['andbot-join-staging', 'relink-relay-staging']);
  assert.ok(SETTINGS.targets.every(({ name }, i) => i < 2 || !name.endsWith('-staging')));
  // a worker the relay binds to goes out before the relay (11-17: instagent-connect, entrypoint Connect)
  const names = SETTINGS.targets.map(({ name }) => name);
  assert.ok(names.indexOf('instagent-connect') < names.indexOf('relink-relay'));
  // the contacts service before the site that binds it (11-29, docs/INVITEE-CONTEXT.md: entrypoint Contacts)
  assert.ok(names.indexOf('instagent-neurips-contacts') < names.indexOf('instagent-neurips-agent'));
  assert.equal(selectTargets('relink-relay')[0].config, 'relink-relay/live/wrangler.toml');
  assert.deepEqual(selectTargets('relink-gate,bio-proxy').map(({ name }) => name), ['bio-proxy', 'relink-gate']);
  for (const value of ['../../worker', '', 'relink', 'router', 'bio-proxy,unknown']) {
    if (value === '') continue;
    assert.throws(() => selectTargets(value), /Unknown deployment target/);
  }
});

test('publishing rejects PRs, other refs, other repositories and absent credentials', () => {
  for (const patch of [
    { GITHUB_REF: 'refs/heads/feature' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_REPOSITORY: 'someone/fork' }, { GITHUB_SHA: 'c'.repeat(40) },
    { CLOUDFLARE_ACCOUNT_ID: 'other' }, { CLOUDFLARE_API_TOKEN: '' }, { GITHUB_TOKEN: '' },
  ]) assert.throws(() => checkPublishEnvironment({ ...ENV, ...patch }, COMMIT));
  assert.doesNotThrow(() => checkPublishEnvironment(ENV, COMMIT));
  assert.doesNotThrow(() => checkPublishEnvironment({ ...ENV, GITHUB_EVENT_NAME: 'workflow_dispatch' }, COMMIT));
});

test('R2 keys are immutable by full commit and reject path injection', () => {
  assert.equal(corpusKeys(COMMIT).source, `${SETTINGS.corpusBucket}/bio/file-texts/${COMMIT}/file-texts.ts`);
  assert.throws(() => corpusKeys('../latest'));
});

test('Wrangler children never receive GitHub credentials and builds receive no deployment credentials', () => {
  const source = { ...ENV, GH_TOKEN: 'test-only-placeholder' };
  const publish = wranglerEnvironment(source, true);
  assert.equal(publish.GITHUB_TOKEN, undefined);
  assert.equal(publish.GH_TOKEN, undefined);
  assert.equal(publish.CLOUDFLARE_API_TOKEN, source.CLOUDFLARE_API_TOKEN);
  const build = wranglerEnvironment(source, false);
  assert.equal(build.CLOUDFLARE_API_TOKEN, undefined);
  assert.equal(build.CLOUDFLARE_ACCOUNT_ID, undefined);
  assert.equal(source.GITHUB_TOKEN, ENV.GITHUB_TOKEN, 'the parent retains credentials only for the GitHub metadata request');
});

test('active version must carry both the commit tag and full SHA message', () => {
  const annotations = { 'workers/tag': COMMIT.slice(0, 12), 'workers/message': `GitHub ${SETTINGS.repository}@${COMMIT}` };
  assert.doesNotThrow(() => checkPublishedVersion({ annotations }, COMMIT));
  assert.throws(() => checkPublishedVersion({ annotations: { ...annotations, 'workers/tag': 'other' } }, COMMIT));
  assert.throws(() => checkPublishedVersion({ annotations: { ...annotations, 'workers/message': 'other manual release' } }, COMMIT));
  assert.throws(() => checkPublishedVersion({ metadata: { annotations } }, COMMIT));
});

test('deploy commands preserve vars and trace the source commit', () => {
  const args = deploymentArgs(selectTargets('bio-proxy')[0], COMMIT, '/tmp/output', false);
  assert.ok(args.includes('--keep-vars'));
  assert.equal(args[args.indexOf('--name') + 1], 'bio-proxy');
  assert.equal(args[args.indexOf('--tag') + 1], COMMIT.slice(0, 12));
  assert.match(args[args.indexOf('--message') + 1], new RegExp(COMMIT));
  const dry = deploymentArgs(selectTargets('bio-proxy')[0], COMMIT, '/tmp/output', true);
  assert.ok(dry.includes('--dry-run'));
  assert.ok(!dry.includes('--tag'));
  // a target's deploy flags: only the Containers rollout, and only on a real deploy
  const t = { name: 'x', config: 'x/wrangler.toml', deployFlags: ['--containers-rollout=none', '--var=EVIL:1'] };
  assert.deepEqual(deploymentArgs(t, COMMIT, '/tmp/output', false).slice(-1), ['--containers-rollout=none']);
  assert.ok(!deploymentArgs(t, COMMIT, '/tmp/output', false).includes('--var=EVIL:1'));
  assert.ok(!deploymentArgs(t, COMMIT, '/tmp/output', true).includes('--containers-rollout=none'));
});

test('Wrangler diagnostics expose controlled exit/phase/API-code/source-location metadata, never raw secret text', () => {
  const secret = 'fake-secret-do-not-log-54e9';
  const args = deploymentArgs(selectTargets('bio-proxy')[0], COMMIT, '/tmp/output', true);
  const error = wranglerFailure({
    code: 2,
    stdout: `CLOUDFLARE_API_TOKEN=${secret}\nraw source body ${secret}\n`,
    stderr: `\u001b[31m[code: 10021]\u001b[0m\n[code: 888888]\n    src/index.ts:42:9:\n/tmp/${secret}.ts:1:1:\n    nonexistent-${secret}.ts:3:2:\n`,
  }, args);
  assert.deepEqual(error.diagnostic, {
    phase: 'build', target: 'bio-proxy', exitCode: 2,
    apiCodes: ['10021', 'unlisted'], locations: ['bio/worker/src/index.ts:42:9'],
  });
  assert.doesNotMatch(error.message, new RegExp(`${secret}|CLOUDFLARE_API_TOKEN|raw source body|888888`));
  assert.match(error.message, /"exitCode":2/);
  assert.match(error.message, /"phase":"build"/);
  assert.match(error.message, /10021/);
  assert.match(error.message, /src\/index\.ts:42:9/);
  assert.equal(wranglerFailure({ code: secret }, ['r2', 'object', 'get']).diagnostic.exitCode, 'unknown');
  assert.equal(wranglerFailure({ code: 'ENOENT' }, ['r2', 'object', 'put']).diagnostic.systemCode, 'ENOENT');
  assert.equal(wranglerFailure({ code: 1 }, ['r2', 'object', 'get']).diagnostic.phase, 'r2-download');
});

test('PR checks build without remote API calls or authenticated commands', async (t) => {
  const f = await fixture(t);
  const result = await runRelease({ command: 'check', commit: COMMIT, names: 'bio-proxy,card-render', workDirectory: f.directory }, f.dependencies);
  assert.equal(result.status, 'validated');
  assert.equal(f.calls.some((call) => call.kind === 'api' || call.kind === 'head'), false);
  assert.equal(f.calls.filter((call) => call.kind === 'run').length, 2);
  assert.ok(f.calls.filter((call) => call.kind === 'run').every((call) => call.args.includes('--dry-run') && !call.authenticated));
});

test('failed R2 download cannot reuse the local generated corpus or deploy', async (t) => {
  const f = await fixture(t, { async run(args) { if (args[0] === 'r2' && args[2] === 'get') throw new Error('Download failed'); } });
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy', workDirectory: f.directory }, f.dependencies), /Download failed/);
  assert.equal(f.copied(), false);
  assert.equal(f.calls.some((call) => call.kind === 'health'), false);
});

test('failed downloaded corpus integrity blocks the build and deployment', async (t) => {
  let verification = 0;
  const f = await fixture(t, { verify() { if (++verification === 2) throw new Error('SHA mismatch'); return { sha256: 'b'.repeat(64) }; } });
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy', workDirectory: f.directory }, f.dependencies), /SHA mismatch/);
  assert.equal(f.copied(), false);
  assert.equal(f.calls.some((call) => call.kind === 'run' && call.args[0] === 'deploy'), false);
});

test('all builds must pass before any Worker deployment', async (t) => {
  const f = await fixture(t);
  const originalRun = f.dependencies.run;
  f.dependencies.run = async (...args) => {
    if (args[0][0] === 'deploy' && args[0].includes('--dry-run') && args[0].some((value) => value.endsWith('card-render/wrangler.toml'))) throw new Error('Build failed');
    return originalRun(...args);
  };
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy,card-render', workDirectory: f.directory }, f.dependencies), /Build failed/);
  assert.equal(f.calls.some((call) => call.kind === 'run' && call.args[0] === 'deploy' && !call.args.includes('--dry-run')), false);
});

test('stale release stops before any Cloudflare writes', async (t) => {
  const f = await fixture(t, { async assertMainHead() { throw new SupersededRelease(); } });
  const result = await runRelease({ command: 'publish', commit: COMMIT, workDirectory: f.directory }, f.dependencies);
  assert.equal(result.status, 'superseded');
  assert.ok(result.targets.every(entry => entry.status === 'skipped'));
  assert.equal(f.calls.some((call) => call.kind === 'run'), false);
});

test('main changing between targets preserves verified deployments and skips remaining writes', async (t) => {
  let checks = 0;
  const f = await fixture(t, { async assertMainHead() {
    if (++checks === 4) throw new SupersededRelease();
  } });
  const result = await runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy,card-render', workDirectory: f.directory }, f.dependencies);
  assert.equal(result.status, 'superseded');
  assert.equal(result.targets[0].status, 'verified');
  assert.ok(result.targets.slice(1).every(entry => entry.status === 'skipped'));
  assert.equal(f.calls.filter(call => call.kind === 'run' && call.args[0] === 'deploy' && !call.args.includes('--dry-run')).length, 1);
});

test('main lookup failure remains a release failure', async (t) => {
  const f = await fixture(t, { async assertMainHead() { throw new Error('GitHub unavailable'); } });
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, workDirectory: f.directory }, f.dependencies), /GitHub unavailable/);
  assert.equal(f.calls.some(call => call.kind === 'run'), false);
});

test('main changing during the build skips every Worker deployment', async (t) => {
  let checks = 0;
  const f = await fixture(t, { async assertMainHead() {
    if (++checks === 2) throw new SupersededRelease();
  } });
  const result = await runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy', workDirectory: f.directory }, f.dependencies);
  assert.equal(result.status, 'superseded');
  assert.ok(result.targets.every(entry => entry.status === 'skipped'));
  assert.equal(f.calls.some(call => call.kind === 'run' && call.args[0] === 'deploy' && !call.args.includes('--dry-run')), false);
});

test('unprovisioned targets stop before R2 writes', async (t) => {
  const f = await fixture(t, { async api() { return []; } });
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy', workDirectory: f.directory }, f.dependencies), /Existing Worker not found/);
  assert.equal(f.calls.some((call) => call.kind === 'run'), false);
});

test('successful publish downloads fresh files, builds all then deploys in order and records versions', async (t) => {
  const f = await fixture(t);
  const result = await runRelease({ command: 'publish', commit: COMMIT, names: 'card-render,bio-proxy', workDirectory: f.directory }, f.dependencies);
  assert.equal(result.status, 'published');
  assert.equal(f.copied(), true);
  assert.deepEqual(result.targets.map(({ name }) => name), ['andbot-join-staging', 'relink-relay-staging', 'bio-proxy', 'card-render']);
  assert.ok(result.targets.every((target) => target.before.deploymentId !== target.after.deploymentId && target.status === 'verified'));
  const commands = f.calls.filter((call) => call.kind === 'run');
  assert.deepEqual(commands.slice(0, 4).map((call) => call.args.slice(0, 3)), [['r2', 'object', 'put'], ['r2', 'object', 'put'], ['r2', 'object', 'get'], ['r2', 'object', 'get']]);
  assert.ok(commands.slice(4, 8).every(call => call.args.includes('--dry-run')));
  assert.ok(commands.slice(8).every(call => !call.args.includes('--dry-run')));
  assert.equal(result.stagingSmoke, 'passed');
  const milestones = f.calls.filter(call => call.kind === 'health' || call.kind === 'smoke').map(call => call.name || call.kind);
  assert.deepEqual(milestones, ['andbot-join-staging', 'relink-relay-staging', 'smoke', 'bio-proxy', 'card-render']);
});

test('step summary is saved before deployment and persists every before/after version after success', async (t) => {
  const f = await fixture(t);
  const summaryPath = join(f.directory, 'step-summary.md');
  f.dependencies.env.GITHUB_STEP_SUMMARY = summaryPath;
  const originalRun = f.dependencies.run;
  let checkedBeforePublish = false;
  f.dependencies.run = async (...args) => {
    if (args[0][0] === 'deploy' && !args[0].includes('--dry-run') && args[0].includes('bio-proxy') && !checkedBeforePublish) {
      const summary = await readFile(summaryPath, 'utf8');
      assert.match(summary, /bio-proxy \| deploying/);
      assert.match(summary, /`bio-proxy-0` \| `version-0` \(100%\)/);
      assert.match(summary, /card-render \| pending/);
      checkedBeforePublish = true;
    }
    return originalRun(...args);
  };
  await runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy,card-render', workDirectory: f.directory }, f.dependencies);
  assert.equal(checkedBeforePublish, true);
  const summary = await readFile(summaryPath, 'utf8');
  assert.match(summary, /## Cloudflare published/);
  assert.equal((summary.match(/## Cloudflare/g) || []).length, 1, 'save refreshes instead of duplicating snapshots');
  assert.match(summary, /bio-proxy \| verified \| `bio-proxy-0` \| `version-0` \(100%\) \| `bio-proxy-1` \| `version-1` \(100%\)/);
  assert.match(summary, /card-render \| verified \| `card-render-0` \| `version-0` \(100%\) \| `card-render-1` \| `version-1` \(100%\)/);
  assert.ok(summary.includes(COMMIT));
  assert.ok(summary.includes(corpusKeys(COMMIT).source));
  assert.ok(summary.includes(corpusKeys(COMMIT).manifest));
  assert.ok(summary.includes('b'.repeat(64)));
});

test('a failed staging business check keeps production pending and records the gate failure', async (t) => {
  const f = await fixture(t, { async smoke() { throw new Error('Staging smoke failed: one item after replay'); } });
  const summary = join(f.directory, 'summary.md');
  f.dependencies.env.GITHUB_STEP_SUMMARY = summary;
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'relink-relay', workDirectory: f.directory }, f.dependencies), /one item after replay/);
  const published = f.calls.filter(call => call.kind === 'run' && call.args[0] === 'deploy' && !call.args.includes('--dry-run'));
  assert.deepEqual(published.map(call => call.args[call.args.indexOf('--name') + 1]), ['andbot-join-staging', 'relink-relay-staging']);
  const report = await readFile(summary, 'utf8');
  assert.match(report, /Staging business smoke: failed/);
  assert.match(report, /\| relink-relay \| pending \|/);
});

test('an incorrectly bound gateway prevents smoke writes and production publication', async (t) => {
  const f = await fixture(t);
  const original = f.dependencies.api;
  f.dependencies.api = path => path.endsWith('/andbot-aie/settings')
    ? { bindings: [{ type: 'service', name: 'STAGING_JOIN', service: 'andbot-join' }] } : original(path);
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'relink-relay', workDirectory: f.directory }, f.dependencies), /gateway staging Join binding/);
  assert.equal(f.calls.some(c => c.kind === 'smoke' || c.kind === 'health' && c.name === 'relink-relay'), false);
});

test('a staging Join with production material storage stops before the first smoke request', async (t) => {
  for (const crosswire of ['FILES', 'DRAFT']) {
    const f = await fixture(t);
    const original = f.dependencies.api;
    f.dependencies.api = async path => {
      const config = await original(path);
      if (path.endsWith('/andbot-join-staging/settings')) {
        const binding = config.bindings.find(b => b.name === crosswire);
        if (crosswire === 'DRAFT') binding.script_name = 'andbot-join';
        else binding.bucket_name = 'andbot-join';
      }
      return config;
    };
    await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'andbot-join', workDirectory: f.directory }, f.dependencies), /staging draft (object|storage)/);
    assert.equal(f.calls.some(c => c.kind === 'smoke' || c.kind === 'health' && c.name === 'andbot-join'), false);
  }
});

test('the isolated NeurIPS site publication leaves staging tests running', async (t) => {
  const f = await fixture(t);
  const result = await runRelease({ command: 'publish', commit: COMMIT, names: 'instagent-neurips-agent', workDirectory: f.directory }, f.dependencies);
  assert.deepEqual(result.targets.map(t => t.name), ['instagent-neurips-agent']);
  assert.equal(f.calls.some(c => c.kind === 'smoke'), false);
});

test('partial deployment failure retains rollback versions and safe actionable diagnostics in the step summary', async (t) => {
  const f = await fixture(t);
  const summaryPath = join(f.directory, 'step-summary.md');
  f.dependencies.env.GITHUB_STEP_SUMMARY = summaryPath;
  const originalRun = f.dependencies.run;
  const secret = 'fake-production-token-never-output';
  f.dependencies.run = async (...args) => {
    if (args[0][0] === 'deploy' && !args[0].includes('--dry-run') && args[0].includes('card-render')) {
      const before = await readFile(summaryPath, 'utf8');
      assert.match(before, /card-render \| deploying \| `card-render-0` \| `version-0` \(100%\)/);
      throw wranglerFailure({ code: 1, stderr: `[code: 10021]\n card-render/index.js:10:3:\n${secret}\n` }, args[0]);
    }
    return originalRun(...args);
  };
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy,card-render', workDirectory: f.directory }, f.dependencies), /Wrangler failed/);
  const summary = await readFile(summaryPath, 'utf8');
  assert.match(summary, /## Cloudflare failed/);
  assert.match(summary, /bio-proxy \| verified \| `bio-proxy-0` \| `version-0` \(100%\) \| `bio-proxy-1` \| `version-1` \(100%\)/);
  assert.match(summary, /card-render \| failed \| `card-render-0` \| `version-0` \(100%\) \| not recorded \| not recorded/);
  assert.match(summary, /"phase":"deploy"/);
  assert.match(summary, /"exitCode":1/);
  assert.match(summary, /10021/);
  assert.match(summary, /card-render\/index\.js:10:3/);
  assert.doesNotMatch(summary, new RegExp(secret));
  assert.ok(summary.includes(COMMIT) && summary.includes(corpusKeys(COMMIT).source) && summary.includes(corpusKeys(COMMIT).manifest) && summary.includes('b'.repeat(64)));
  const [runDirectory] = await readdir(f.directory, { withFileTypes: true }).then((entries) => entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name));
  const record = JSON.parse(await readFile(join(f.directory, runDirectory, 'release.json'), 'utf8'));
  assert.equal(record.targets.find(t => t.name === 'bio-proxy').after.versions[0].version_id, 'version-1');
  assert.equal(record.targets.find(t => t.name === 'card-render').before.versions[0].version_id, 'version-0');
  assert.equal(record.diagnostic.exitCode, 1);
});

test('a failed health check still preserves the newly active and rollback versions', async (t) => {
  const f = await fixture(t, { async health(target) { if (target.name === 'bio-proxy') throw new Error('Public GET health check failed for bio-proxy'); } });
  const summaryPath = join(f.directory, 'step-summary.md');
  f.dependencies.env.GITHUB_STEP_SUMMARY = summaryPath;
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy,card-render', workDirectory: f.directory }, f.dependencies), /health check failed/);
  const summary = await readFile(summaryPath, 'utf8');
  assert.match(summary, /bio-proxy \| failed \| `bio-proxy-0` \| `version-0` \(100%\) \| `bio-proxy-1` \| `version-1` \(100%\)/);
  assert.match(summary, /card-render \| pending/);
});

test('workflow is main-only for publishing, read-only by default and never cancels production', async () => {
  const yaml = await readFile(new URL('../../.github/workflows/cloudflare.yml', import.meta.url), 'utf8');
  assert.match(yaml, /branches: \[main\]/);
  assert.match(yaml, /contents: read/);
  assert.match(yaml, /cancel-in-progress: false/);
  assert.match(yaml, /github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(yaml, /^\s*(pull_request_target|workflow_run):|pull-requests: write/m);
  const artifacts = [...yaml.matchAll(/uses: actions\/upload-artifact@[\da-f]+[^\n]*\n((?: +[^\n]+\n?)+)/g)];
  assert.equal(artifacts.length, 1);
  assert.deepEqual(artifacts[0][1].split('\n').filter(line => line.trim().startsWith('path:')).map(line => line.trim()),
    ['path: ${{ runner.temp }}/release-status.json']);
  const uses = [...yaml.matchAll(/uses: ([^\s#]+)/g)].map((match) => match[1]);
  assert.ok(uses.length > 0 && uses.every((value) => /@[0-9a-f]{40}$/.test(value)));
  assert.equal((yaml.match(/secrets\.CLOUDFLARE_API_TOKEN/g) || []).length, 1);
});

// 11-24: a push that only touches neu.rip's site deploys only its Worker, so staging's objects are not reset mid-test
test('a front-end-only push publishes only instagent-neurips-agent; anything unclear publishes every target', async () => {
  const yaml = await readFile(new URL('../../.github/workflows/cloudflare.yml', import.meta.url), 'utf8');
  assert.match(yaml, /grep -qv '\^relink-onepager\/neurips-site\/'; then targets=instagent-neurips-agent; fi/);
  assert.match(yaml, /git merge-base --is-ancestor "\$last" HEAD/);
  assert.match(yaml, /if \[ -n "\$RELEASE_TARGETS" \]; then npm run cloudflare:publish -- --targets "\$RELEASE_TARGETS"; else npm run cloudflare:publish; fi/);
  assert.ok(SETTINGS.targets.some(({ name }) => name === 'instagent-neurips-agent'));
  assert.match(yaml, /grep -qv '\\\.md\$'; then targets=none; fi/);
  const deploy = yaml.split('\n  deploy:\n')[1];
  assert.match(deploy, /- name: Install locked dependencies without deployment credentials\n +if: steps\.scope\.outputs\.targets != 'none'/);
  assert.match(deploy, /- name: Build the andbot-join cloud desktop image\n +if: steps\.scope\.outputs\.targets == ''/);
  assert.match(deploy, /- name: Publish the verified main revision\n +if: steps\.scope\.outputs\.targets != 'none'/);
});

// 11-06: a version just uploaded read as 404 for a few seconds and failed three releases
test('a version read as 404 right after upload is tried again', async () => {
  const { createDependencies } = await import('../../scripts/cloudflare/release.mjs');
  let n = 0;
  const fetchImpl = async () => { n++; return n < 3 ? { ok: false, status: 404, json: async () => ({ success: false, errors: [] }) } : { ok: true, status: 200, json: async () => ({ success: true, result: { id: 'v' } }) }; };
  const d = createDependencies({ env: { CLOUDFLARE_API_TOKEN: 't', RELEASE_RETRY_MS: '1' }, fetchImpl });
  assert.deepEqual(await d.api('/workers/scripts/x/versions/v'), { id: 'v' });
  assert.equal(n, 3);
  n = -10;
  await assert.rejects(d.api('/workers/scripts/x'), /metadata request failed \(404/);
  assert.equal(n, -9);
});

test('a 5xx from the Cloudflare API is tried again', async () => {
  const { createDependencies } = await import('../../scripts/cloudflare/release.mjs');
  let n = 0;
  const fetchImpl = async () => { n++; return n < 2 ? { ok: false, status: 503, json: async () => null } : { ok: true, status: 200, json: async () => ({ success: true, result: [] }) }; };
  const d = createDependencies({ env: { CLOUDFLARE_API_TOKEN: 't', RELEASE_RETRY_MS: '1' }, fetchImpl });
  assert.deepEqual(await d.api('/workers/scripts'), []);
  assert.equal(n, 2);
});

test("relay harness: the agenda tools pass the harness's tool filter (11-17: they were dropped, a link never made)", async () => {
  const src = await readFile(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
  assert.match(src, /TOOLS\.test\(String\(c\.tool \|\| ""\)\)\) \|\| env\.CONNECT && AGENDA_TOOLS\.has\(/);
});

test("relay harness: a turn that called an agenda tool is written after its result (11-17: an invented link went out)", async () => {
  const src = await readFile(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
  assert.match(src, /const read = calls\.some\(\(c\) => AGENDA_TOOLS\.has\(/);
  assert.match(src, /if \(step === 0 && !bad && !read && /);
});

// 11-19: two releases stopped at "No new active deployment recorded" for Workers that had in fact deployed; the
// deployments list lagged. It is read again (a few times, growing waits) before the release fails
test('a deployments list that lags the deploy is read again before failing', async (t) => {
  const f = await fixture(t);
  const api = f.dependencies.api, stale = new Map();
  f.dependencies.env = { ...f.dependencies.env, RELEASE_RETRY_MS: '1' };
  f.dependencies.api = async (path) => {
    const name = path.split('/')[3];
    if (path.endsWith('/deployments') && !stale.has(name)) { stale.set(name, 0); }
    // the first read after a deploy still shows the old deployment
    if (path.endsWith('/deployments') && stale.get(name) === 1) { stale.set(name, 2); return { deployments: [{ id: `${name}-0`, versions: [{ version_id: 'version-0', percentage: 100 }] }] }; }
    if (path.endsWith('/deployments') && stale.get(name) === 0) stale.set(name, 1);
    return api(path);
  };
  const result = await runRelease({ command: 'publish', commit: COMMIT, names: 'card-render,bio-proxy', workDirectory: f.directory }, f.dependencies);
  assert.equal(result.status, 'published');
  assert.ok(result.targets.every((target) => target.status === 'verified' && target.before.deploymentId !== target.after.deploymentId));
});

test('a deployment that never shows up still fails the release', async (t) => {
  const f = await fixture(t);
  f.dependencies.env = { ...f.dependencies.env, RELEASE_RETRY_MS: '1' };
  const api = f.dependencies.api;
  f.dependencies.api = async (path) => path.endsWith('/bio-proxy/deployments') ? { deployments: [{ id: 'never-changes', versions: [{ version_id: 'version-0', percentage: 100 }] }] } : api(path);
  await assert.rejects(runRelease({ command: 'publish', commit: COMMIT, names: 'bio-proxy', workDirectory: f.directory }, f.dependencies), /No new active deployment recorded for bio-proxy/);
});

test('a merge to main ships what its pull request tested: the suites run on pull requests, not again on the push (12-01)', async () => {
  const w = await readFile(new URL('../../.github/workflows/cloudflare.yml', import.meta.url), 'utf8');
  assert.match(w, /  tests:\n[^]*?    if: github\.event_name != 'push'/);
  assert.match(w, /if \[\[ "\$EVENT" == push \]\]; then \[\[ "\$TEST_RESULT" == skipped \|\| "\$TEST_RESULT" == success \]\] && \[\[ "\$BUILD_RESULT" == success \]\]; exit; fi/);
});

test('with the suites skipped on a push, release-current and deploy still run (always() + validate success)', async () => {
  const w = await readFile(new URL('../../.github/workflows/cloudflare.yml', import.meta.url), 'utf8');
  assert.match(w, /  release-current:\n[^]*?    if: always\(\) && needs\.validate\.result == 'success' && github\.ref == 'refs\/heads\/main'/);
  assert.match(w, /  deploy:\n    if: always\(\) && needs\.validate\.result == 'success' && needs\.release-current\.result == 'success' && needs\.release-current\.outputs\.current == 'true'/);
});
