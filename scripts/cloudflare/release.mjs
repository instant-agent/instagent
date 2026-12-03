#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, copyFile, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { generateFileTexts, verifyFileTexts } from '../../bio/worker/scripts/file-texts.mjs';
import { checkStagingBindings, runStagingSmoke } from './staging-smoke.mjs';

const exec = promisify(execFile);
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const SETTINGS = JSON.parse(await readFile(new URL('./targets.json', import.meta.url), 'utf8'));
const WRANGLER = join(ROOT, 'bio/worker/node_modules/wrangler/bin/wrangler.js');
const CORPUS = join(ROOT, 'bio/worker/src/file-texts.ts');
const DIAGNOSTIC_API_CODES = new Set(['10000', '10021', '10063', '10068']);

export class SupersededRelease extends Error {
  constructor() { super('Release superseded by a newer main commit'); }
}

function safeApiCodes(values) {
  const codes = [...new Set(values.map(String))];
  const allowed = codes.filter((code) => DIAGNOSTIC_API_CODES.has(code));
  if (codes.some((code) => !DIAGNOSTIC_API_CODES.has(code))) allowed.push('unlisted');
  return allowed;
}

export function wranglerFailure(error, args, root = ROOT) {
  const phase = args[0] === 'r2' ? (args[2] === 'put' ? 'r2-upload' : 'r2-download')
    : args.includes('--dry-run') ? 'build' : 'deploy';
  const target = SETTINGS.targets.find(({ name }) => name === args[args.indexOf('--name') + 1])?.name || 'corpus';
  const exitCode = Number.isInteger(error.code) && error.code >= 0 && error.code <= 255 ? error.code : 'unknown';
  const systemCode = ['ENOENT', 'EACCES', 'ETIMEDOUT'].includes(error.code) ? error.code : undefined;
  const output = `${error.stdout || ''}\n${error.stderr || ''}`.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  const apiCodes = safeApiCodes([...output.matchAll(/\[code:\s*(\d{1,6})\]/g)].map((match) => match[1]));
  const config = args.indexOf('--config');
  const bases = [root, ...(config >= 0 ? [dirname(args[config + 1])] : [])];
  const locations = [];
  for (const match of output.matchAll(/(?:^|\s)([A-Za-z0-9_./-]+\.(?:[cm]?[jt]sx?|toml|jsonc?)):(\d{1,7}):(\d{1,7})(?::|\s|$)/g)) {
    const path = bases.map((base) => resolve(base, match[1])).find((candidate) => {
      const local = relative(root, candidate);
      return local && !local.startsWith('..') && !isAbsolute(local) && existsSync(candidate);
    });
    if (path) locations.push(`${relative(root, path)}:${Number(match[2])}:${Number(match[3])}`);
    if (locations.length === 3) break;
  }
  const diagnostic = { phase, target, exitCode, ...(systemCode ? { systemCode } : {}), apiCodes, locations: [...new Set(locations)] };
  const failure = new Error(`Wrangler failed: ${JSON.stringify(diagnostic)}`);
  failure.diagnostic = diagnostic;
  return failure;
}

export function selectTargets(names) {
  if (!names) return SETTINGS.targets;
  const wanted = names.split(',');
  if (!wanted.length || wanted.some((name) => !SETTINGS.targets.some((target) => target.name === name))) {
    throw new Error('Unknown deployment target; use the explicit target names from targets.json');
  }
  return SETTINGS.targets.filter((target) => wanted.includes(target.name));
}

export function checkCommit(commit) {
  if (!/^[0-9a-f]{40}$/.test(commit || '')) throw new Error('A full 40-character Git commit SHA is required');
  return commit;
}

export function checkPublishEnvironment(env, commit) {
  checkCommit(commit);
  if (env.GITHUB_REF !== `refs/heads/${SETTINGS.branch}`
    || !['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)
    || env.GITHUB_REPOSITORY !== SETTINGS.repository || env.GITHUB_SHA !== commit) {
    throw new Error('Production publishing is restricted to trusted main push/manual runs in this repository');
  }
  if (env.CLOUDFLARE_ACCOUNT_ID !== SETTINGS.accountId) throw new Error('CLOUDFLARE_ACCOUNT_ID does not match the production account');
  if (!env.CLOUDFLARE_API_TOKEN?.trim()) throw new Error('Missing GitHub Secret CLOUDFLARE_API_TOKEN');
  if (!env.GITHUB_TOKEN?.trim()) throw new Error('Missing read-only GITHUB_TOKEN for the main-head check');
}

export function deploymentArgs(target, commit, outdir, dryRun) {
  const args = ['deploy', '--config', join(ROOT, target.config), '--name', target.name, '--keep-vars', '--outdir', outdir];
  if (dryRun) args.push('--dry-run');
  else args.push('--tag', commit.slice(0, 12), '--message', `GitHub ${SETTINGS.repository}@${commit}`);
  // a target's own deploy flags (targets.json deployFlags), allowlisted: only how its Containers roll out (11-02:
  // andbot-join's Desk container held back while the CI token cannot deploy Containers, so the Worker and the
  // targets after it still go out)
  if (!dryRun) args.push(...(target.deployFlags || []).filter((flag) => /^--containers-rollout=(none|immediate|gradual)$/.test(flag)));
  return args;
}

export function corpusKeys(commit) {
  checkCommit(commit);
  const prefix = `${SETTINGS.corpusBucket}/${SETTINGS.corpusPrefix}/${commit}`;
  return { source: `${prefix}/file-texts.ts`, manifest: `${prefix}/manifest.json` };
}

export function wranglerEnvironment(env, authenticated) {
  const childEnv = { ...env, WRANGLER_SEND_METRICS: 'false', CI: 'true' };
  // GitHub credentials belong only to the parent process's main-head lookup.
  delete childEnv.GITHUB_TOKEN;
  delete childEnv.GH_TOKEN;
  if (!authenticated) {
    delete childEnv.CLOUDFLARE_API_TOKEN;
    delete childEnv.CLOUDFLARE_ACCOUNT_ID;
  }
  return childEnv;
}

export function checkPublishedVersion(version, commit) {
  // Wrangler 4.100.0's versions API uses top-level annotations (not metadata.annotations).
  if (version.annotations?.['workers/tag'] !== commit.slice(0, 12)
    || version.annotations?.['workers/message'] !== `GitHub ${SETTINGS.repository}@${commit}`) {
    throw new Error('Active Worker version does not match the requested GitHub commit');
  }
}

export function createDependencies({ env = process.env, root = ROOT, fetchImpl = fetch } = {}) {
  return {
    env,
    smoke: () => runStagingSmoke({ fetchImpl }),
    async run(args, logFile, authenticated = false) {
      const childEnv = wranglerEnvironment(env, authenticated);
      try {
        const result = await exec(process.execPath, [WRANGLER, ...args], {
          cwd: root, env: childEnv, maxBuffer: 8 * 1024 * 1024,
        });
        await writeFile(logFile, result.stdout + result.stderr, { mode: 0o600 });
      } catch (error) {
        await writeFile(logFile, String(error.stdout || '') + String(error.stderr || ''), { mode: 0o600 });
        // Only allowlisted metadata escapes the local log, never raw messages or source excerpts.
        throw wranglerFailure(error, args, root);
      }
    },
    async api(path) {
      // a version just uploaded can read as 404 for a few seconds (11-06: three releases failed on
      // /workers/scripts/<name>/versions/<id> right after "Build passed"); tried again before failing
      let response, body;
      for (let attempt = 0; attempt < 6; attempt++) {
        response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${SETTINGS.accountId}${path}`, {
          headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` }, signal: AbortSignal.timeout(30_000),
        });
        body = await response.json().catch(() => null);
        // and a 5xx from the API itself (78ea790: 503 on /workers/scripts)
        const again = response.status >= 500 || (response.status === 404 && /\/versions\//.test(path));
        if (!again || attempt === 5) break;
        await new Promise((resolve) => setTimeout(resolve, (env.RELEASE_RETRY_MS ? Number(env.RELEASE_RETRY_MS) : 5000) * (attempt + 1)));
      }
      if (!response.ok || !body?.success) {
        const codes = safeApiCodes((body?.errors || []).map((error) => error.code)).join(',') || 'unknown';
        throw new Error(`Cloudflare metadata request failed (${response.status}, codes ${codes}): ${path}`);
      }
      return body.result;
    },
    async assertMainHead(commit) {
      const response = await fetchImpl(`https://api.github.com/repos/${SETTINGS.repository}/git/ref/heads/${SETTINGS.branch}`, {
        headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`Cannot verify current main head (HTTP ${response.status})`);
      const data = await response.json();
      checkCommit(data.object?.sha);
      if (data.object.sha !== commit) throw new SupersededRelease();
    },
    async health(target) {
      if (!target.health) return;
      const { url, status, json, text } = target.health;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const response = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
          if (response.status !== status) throw new Error('Unexpected status');
          if (json) {
            const data = await response.json();
            if (!Object.entries(json).every(([key, value]) => data[key] === value)) throw new Error('Unexpected JSON');
          } else if (text && !(await response.text()).toLowerCase().includes(text)) throw new Error('Unexpected HTML');
          return;
        } catch {
          if (attempt === 3) throw new Error(`Public GET health check failed for ${target.name}`);
          await new Promise((done) => setTimeout(done, 3000));
        }
      }
    },
    generate(options) { return generateFileTexts(options); },
    verify(options) { return verifyFileTexts(options); },
    copy: copyFile,
  };
}

async function buildAll(targets, commit, work, dependencies) {
  for (const target of targets) {
    const out = join(work, 'bundles', target.name);
    await mkdir(out, { recursive: true });
    await dependencies.run(deploymentArgs(target, commit, out, true), join(work, `${target.name}-build.log`));
    console.log(`Build passed: ${target.name}`);
  }
}

function snapshot(deployments) {
  const latest = deployments.deployments?.[0];
  if (!latest?.id || !Array.isArray(latest.versions) || !latest.versions.length) {
    throw new Error('Worker deployment metadata did not include an active version');
  }
  return { deploymentId: latest.id, versions: latest.versions.map(({ version_id, percentage }) => ({ version_id, percentage })) };
}

async function preflight(targets, dependencies) {
  const scripts = await dependencies.api('/workers/scripts');
  const names = new Set(scripts.map((script) => script.id));
  for (const target of targets) {
    if (!names.has(target.name)) throw new Error(`Existing Worker not found: ${target.name}; provisioning is not part of this release`);
    const settings = await dependencies.api(`/workers/scripts/${target.name}/settings`);
    for (const binding of settings.bindings || []) {
      if (binding.type === 'service' && !names.has(binding.service)) throw new Error(`Missing service dependency for ${target.name}: ${binding.service}`);
    }
  }
  await dependencies.api(`/r2/buckets/${SETTINGS.corpusBucket}`);
}

export async function runRelease({ command, commit, names, workDirectory }, dependencies = createDependencies()) {
  checkCommit(commit);
  const selected = selectTargets(names);
  // NeurIPS-site-only pushes intentionally do not restart ongoing tests on staging.
  const gate = command === 'publish' && !(selected.length === 1 && selected[0].name === 'instagent-neurips-agent');
  const targets = gate ? SETTINGS.targets.filter(target => target.name.endsWith('-staging') || selected.includes(target)) : selected;
  if (!['check', 'publish'].includes(command)) throw new Error('Choose check or publish');
  if (command === 'publish') checkPublishEnvironment(dependencies.env, commit);
  const base = workDirectory || join(ROOT, '.release');
  await mkdir(base, { recursive: true });
  const work = await mkdtemp(join(base, `${command}-${commit.slice(0, 12)}-`));
  const source = join(work, 'file-texts.ts');
  const manifest = join(work, 'manifest.json');
  const corpus = dependencies.generate({ outputPath: source, manifestPath: manifest, commit });
  dependencies.verify({ inputPath: source, manifestPath: manifest, commit });
  const keys = corpusKeys(commit);
  const report = {
    schemaVersion: 1, commit, accountId: SETTINGS.accountId,
    corpus: { ...keys, sha256: corpus.sha256 },
    targets: targets.map(({ name, config }) => ({ name, config, status: 'pending' })), status: 'started',
    ...(gate ? { stagingSmoke: 'pending' } : {}),
  };
  const reportPath = join(work, 'release.json');
  const summarize = async () => {
    if (!dependencies.env.GITHUB_STEP_SUMMARY) return;
    const versions = (state) => state?.versions?.map(({ version_id, percentage }) => `\`${version_id}\` (${percentage}%)`).join(', ') || 'not recorded';
    const rows = report.targets.map((target) => `| ${target.name} | ${target.status} | ${target.before ? `\`${target.before.deploymentId}\`` : 'not recorded'} | ${versions(target.before)} | ${target.after ? `\`${target.after.deploymentId}\`` : 'not recorded'} | ${versions(target.after)} |`).join('\n');
    // This step owns its summary file. Refresh instead of appending duplicate snapshots.
    const smokeSummary = report.stagingSmoke ? '\nStaging business smoke: ' + report.stagingSmoke + '\n' : '';
    await writeFile(dependencies.env.GITHUB_STEP_SUMMARY,
      `## Cloudflare ${report.status}\n\nCommit: \`${commit}\`\n\nR2 corpus: \`${keys.source}\`\n\nR2 manifest: \`${keys.manifest}\`\n\nSHA-256: \`${corpus.sha256}\`\n\n| Worker | Status | Before deployment | Before version(s) | After deployment | After version(s) |\n| --- | --- | --- | --- | --- | --- |\n${rows}\n${report.failure ? `\nFailure: ${report.failure}\n` : ''}` + smokeSummary,
      { mode: 0o600 });
  };
  const save = async () => {
    await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
    await summarize();
  };
  let activeTarget;
  await save();
  try {
    if (command === 'publish') {
      await dependencies.assertMainHead(commit);
      await preflight(targets, dependencies);
      await dependencies.run(['r2', 'object', 'put', keys.source, '--file', source, '--remote'], join(work, 'r2-upload-source.log'), true);
      await dependencies.run(['r2', 'object', 'put', keys.manifest, '--file', manifest, '--remote'], join(work, 'r2-upload-manifest.log'), true);
      // New paths ensure a failed download cannot accidentally reuse a previous local corpus.
      const downloaded = join(work, 'downloaded-file-texts.ts');
      const downloadedManifest = join(work, 'downloaded-manifest.json');
      await dependencies.run(['r2', 'object', 'get', keys.source, '--file', downloaded, '--remote'], join(work, 'r2-download-source.log'), true);
      await dependencies.run(['r2', 'object', 'get', keys.manifest, '--file', downloadedManifest, '--remote'], join(work, 'r2-download-manifest.log'), true);
      const verified = dependencies.verify({ inputPath: downloaded, manifestPath: downloadedManifest, commit });
      if (verified.sha256 !== corpus.sha256) throw new Error('Downloaded R2 corpus does not match this checkout');
      await dependencies.copy(downloaded, CORPUS);
    } else await dependencies.copy(source, CORPUS);
    // The complete build barrier runs before the first Worker deployment.
    await buildAll(targets, commit, work, dependencies);
    if (command === 'publish') {
      await dependencies.assertMainHead(commit);
      for (const target of targets) {
        if (gate && !target.name.endsWith('-staging') && report.stagingSmoke !== 'passed') throw new Error('Production requires the staging business gate');
        const entry = report.targets.find(({ name }) => name === target.name);
        activeTarget = entry;
        entry.before = snapshot(await dependencies.api(`/workers/scripts/${target.name}/deployments`));
        entry.status = 'deploying';
        await save();
        await dependencies.assertMainHead(commit);
        await dependencies.run(deploymentArgs(target, commit, join(work, 'bundles', target.name), false), join(work, `${target.name}-deploy.log`), true);
        entry.after = snapshot(await dependencies.api(`/workers/scripts/${target.name}/deployments`));
        // the deployments list can lag the deploy by a few seconds (11-19: andbot-aie and bio-proxy were deployed but read
        // as unchanged, and the release stopped with every later Worker undeployed); read it again before failing
        const wait = dependencies.env.RELEASE_RETRY_MS ? Number(dependencies.env.RELEASE_RETRY_MS) : 5000;
        for (let attempt = 0; entry.after.deploymentId === entry.before.deploymentId && attempt < 5; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, wait * (attempt + 1)));
          entry.after = snapshot(await dependencies.api(`/workers/scripts/${target.name}/deployments`));
        }
        if (entry.after.deploymentId === entry.before.deploymentId) throw new Error(`No new active deployment recorded for ${target.name}`);
        if (entry.after.versions.length !== 1 || entry.after.versions[0].percentage !== 100) {
          throw new Error(`Unexpected traffic split after deploying ${target.name}`);
        }
        const versionId = entry.after.versions[0].version_id;
        const version = await dependencies.api(`/workers/scripts/${target.name}/versions/${versionId}`);
        if (version.id !== versionId) throw new Error(`Wrong version metadata returned for ${target.name}`);
        checkPublishedVersion(version, commit);
        await dependencies.health(target);
        entry.status = 'verified';
        await save();
        activeTarget = undefined;
        console.log(`Published and verified: ${target.name}`);
        if (gate && target.name === 'relink-relay-staging') {
          if (report.targets.find(t => t.name === 'andbot-join-staging')?.status !== 'verified') throw new Error('Both staging versions must be verified before the business gate');
          report.stagingSmoke = 'running';
          await save();
          await checkStagingBindings(dependencies.api);
          await dependencies.smoke();
          report.stagingSmoke = 'passed';
          await save();
          await dependencies.assertMainHead(commit);
        }
      }
    }
    report.status = command === 'publish' ? 'published' : 'validated';
    if (command === 'check') for (const target of report.targets) target.status = 'validated';
    await save();
    console.log(`Release ${report.status}; integrity metadata: ${reportPath}`);
    return report;
  } catch (error) {
    if (error instanceof SupersededRelease) {
      report.status = 'superseded';
      for (const entry of report.targets) {
        if (entry.status !== 'verified') entry.status = 'skipped';
      }
      await save();
      console.log(error.message);
      return report;
    }
    report.status = 'failed';
    if (report.stagingSmoke === 'running') report.stagingSmoke = 'failed';
    if (activeTarget) activeTarget.status = 'failed';
    if (error.diagnostic) report.diagnostic = error.diagnostic;
    // Errors exposed here are controlled metadata-only messages, never upstream bodies.
    report.failure = error.message;
    await save();
    throw error;
  }
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { commit: { type: 'string' }, targets: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) return console.log('Usage: release.mjs list | check [--commit SHA] [--targets name,name]');
  if (positionals.length !== 1) throw new Error('Choose exactly one command (use --help)');
  if (positionals[0] === 'list') return console.log(JSON.stringify(SETTINGS, null, 2));
  if (positionals[0] !== 'check') throw new Error('Use a deployment configuration you own and explicitly trigger the standalone workflow');
  const commit = values.commit || process.env.GITHUB_SHA || (await exec('git', ['rev-parse', 'HEAD'], { cwd: ROOT })).stdout.trim();
  await runRelease({ command: positionals[0], commit, names: values.targets });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => { console.error(`release: ${error.message}`); process.exitCode = 1; });
}
