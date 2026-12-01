import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const exec = promisify(execFile);
const { repository, branch } = JSON.parse(await readFile(new URL('./targets.json', import.meta.url)));
const publishStep = 'Publish the verified main revision';
const shaPattern = /^[0-9a-f]{40}$/;

export function parseCandidates(input) {
  const seen = new Set();
  return (input || '').trim().split(/[\s,]+/).map(item => {
    const [number, sha, ...rest] = item.split('@');
    if (!/^[1-9]\d*$/.test(number) || !shaPattern.test(sha || '') || rest.length || seen.has(number)) {
      throw new Error('Supply distinct PRs as number@full-lowercase-head-sha, in merge order.');
    }
    seen.add(number);
    return { number, sha };
  });
}

function github() {
  const gh = async args => (await exec('gh', args, { maxBuffer: 8 * 1024 * 1024 })).stdout;
  const request = async (path, args = []) => JSON.parse(await gh(['api', '--hostname', 'github.com', path, ...args]));
  const api = (path, args) => request(`repos/${repository}/${path}`, args);
  return {
    user: async () => (await request('user')).login,
    async variable(name) {
      try {
        return (await api(`actions/variables/${name}`)).value;
      } catch (error) {
        throw new Error(`Cannot read repository Actions variable ${name}. Check configuration and access. ${error.message}`);
      }
    },
    head: async () => (await api(`git/ref/heads/${branch}`)).object.sha,
    pr: number => api(`pulls/${number}`),
    compare: (base, head) => api(`compare/${base}...${head}?per_page=1`),
    async runs(sha, ref, event) {
      const query = new URLSearchParams({ head_sha: sha, branch: ref, event, per_page: '1' });
      return (await api(`actions/workflows/cloudflare.yml/runs?${query}`)).workflow_runs;
    },
    jobs: async run => (await api(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`)).jobs,
    async report(run) {
      const name = `release-status-${run.id}-${run.run_attempt}`;
      const { artifacts } = await api(`actions/runs/${run.id}/artifacts?name=${name}`);
      if (!artifacts.length) return null;
      if (artifacts.length !== 1 || artifacts[0].expired) throw new Error('Release status artifact is unavailable.');
      const dir = await mkdtemp(join(tmpdir(), 'intercontext-release-status-'));
      try {
        await gh(['run', 'download', String(run.id), '--repo', `github.com/${repository}`, '--name', name, '--dir', dir]);
        return JSON.parse(await readFile(join(dir, 'release-status.json'), 'utf8'));
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
    merge: ({ number, sha }) => api(`pulls/${number}/merge`, ['--method', 'PUT', '-f', `sha=${sha}`, '-f', 'merge_method=merge']),
  };
}

// GitHub sometimes returns an empty pull_requests array, including for same-repo PRs.
// Scope the trusted workflow by event, exact head commit, branch and head repository.
async function latestRun(api, sha, ref, events) {
  const responses = await Promise.all(events.map(event => api.runs(sha, ref, event)));
  const matches = responses.flat().filter(run =>
    run.head_sha === sha && run.head_branch === ref && events.includes(run.event)
    && run.head_repository?.full_name === repository);
  return matches.sort((a, b) => b.id - a.id)[0];
}

function releaseLink(run) {
  return `https://github.com/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}`;
}

async function releaseReady(api, sha) {
  const run = await latestRun(api, sha, branch, ['push', 'workflow_dispatch']);
  if (!run || run.status !== 'completed') return false;
  const link = releaseLink(run);
  const name = `release-status-${run.id}-${run.run_attempt}`;
  const evidence = `Per-target status and deployment IDs: ${link} (job summary and artifact ${name}).`;
  if (run.conclusion !== 'success') throw new Error(`main ${sha} release ${run.conclusion}. ${evidence}`);
  try {
    const jobs = await api.jobs(run);
    const deploy = jobs.find(job => job.name === 'deploy');
    if (deploy?.conclusion !== 'success') throw new Error('Deploy job did not succeed.');
    const publish = deploy.steps?.find(step => step.name === publishStep);
    const report = await api.report(run);
    if (report === null) {
      // Older push workflows had no artifact step. Only an actual successful
      // publication qualifies. A skipped deploy or missing new artifact never does.
      const oldWorkflow = !deploy.steps?.some(step => /release[- ]status/i.test(step.name));
      if (oldWorkflow && run.event === 'push' && publish?.conclusion === 'success'
          && jobs.some(job => job.name === 'validate' && job.conclusion === 'success')) return true;
      throw new Error('Missing release status artifact.');
    }
    if (report.commit !== sha || !Array.isArray(report.targets)) throw new Error('Unexpected release report revision or targets.');
    if (report.status === 'skipped' && report.targets.length === 0 && publish?.conclusion === 'skipped') return true;
    if (report.status === 'published' && publish?.conclusion === 'success' && report.targets.length > 0
        && report.targets.every(target => target.name && target.status === 'verified')) return true;
    throw new Error('Release scope or target verification is incomplete.');
  } catch (error) {
    throw new Error(`${error.message} ${evidence}`);
  }
}

function checkPr(pr, candidate) {
  if (pr.base?.repo?.full_name !== repository || pr.base.ref !== branch || pr.head?.repo?.full_name !== repository
      || pr.head.sha !== candidate.sha) throw new Error(`PR #${candidate.number} changed head, base, or source repository. Recheck the PR before resubmitting.`);
  if (!pr.merged && (pr.state !== 'open' || pr.draft)) throw new Error(`PR #${candidate.number} is closed or a draft.`);
}

async function validateReady(api, pr) {
  const run = await latestRun(api, pr.head.sha, pr.head.ref, ['pull_request']);
  if (!run || run.status !== 'completed') return false;
  const jobs = await api.jobs(run);
  if (run.conclusion !== 'success' || !jobs.some(job => job.name === 'validate' && job.conclusion === 'success')) {
    throw new Error(`Latest PR validation did not pass: ${releaseLink(run)}`);
  }
  return true;
}

async function requireClear(api) {
  if (await api.variable('STAGING_TEST_HOLD') !== 'clear') throw new Error('STAGING_TEST_HOLD must be explicitly clear. Resume after the testing owner clears the hold.');
}

async function requireOwner(api, actors) {
  const owners = JSON.parse(await api.variable('RELEASE_QUEUE_OWNERS'));
  if (!Array.isArray(owners) || !actors?.length || actors.some(actor =>
    !actor || !owners.some(owner => typeof owner === 'string' && owner.toLowerCase() === actor.toLowerCase()))) {
    throw new Error('Release owner authorization is required.');
  }
}

export async function runQueue(api, candidates, { actors, check = false, log = console.log, wait } = {}) {
  await requireOwner(api, actors);
  const deadline = Date.now() + 120 * 60 * 1000;
  const pause = wait || (async reason => {
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${reason}.`);
    log(`Waiting for ${reason}.`);
    await delay(30_000);
  });
  async function waitRelease(sha) {
    while (!(await releaseReady(api, sha))) await pause(`release of main ${sha}`);
    log(`Release confirmed for main ${sha}.`);
  }
  for (const candidate of candidates) {
    while (true) {
      await requireClear(api);
      const pr = await api.pr(candidate.number);
      checkPr(pr, candidate);
      if (pr.merged) {
        if (!shaPattern.test(pr.merge_commit_sha || '')) throw new Error('Merged PR has no merge commit.');
        await waitRelease(pr.merge_commit_sha);
        break;
      }
      const base = await api.head();
      await waitRelease(base);
      const comparison = await api.compare(base, candidate.sha);
      if (comparison.merge_base_commit?.sha !== base || comparison.behind_by !== 0) {
        throw new Error(`PR #${candidate.number} does not include current main ${base}. Update the branch, validate it and approve its new SHA.`);
      }
      if (!(await validateReady(api, pr))) {
        await pause(`validation of #${candidate.number} at ${candidate.sha}`);
        continue;
      }
      const current = await api.pr(candidate.number);
      checkPr(current, candidate);
      if (current.merged) continue;
      if (current.mergeable_state === 'unknown' || current.mergeable == null) {
        await pause(`mergeability of #${candidate.number}`);
        continue;
      }
      if (!current.mergeable || current.mergeable_state !== 'clean') {
        throw new Error(`PR #${candidate.number} merge state is ${current.mergeable_state}. Resolve reviews, conflicting changes or required checks before resuming.`);
      }
      await requireOwner(api, actors);
      await requireClear(api);
      if (await api.head() !== base) continue;
      if (check) {
        log(`#${candidate.number} at ${candidate.sha} is eligible against current main ${base}.`);
        break;
      }
      const result = await api.merge(candidate);
      if (!result.merged || !shaPattern.test(result.sha || '')) throw new Error(`GitHub did not confirm the merge of #${candidate.number}. Check its state before retrying.`);
      log(`Merged #${candidate.number} as ${result.sha}.`);
      await waitRelease(result.sha);
      break;
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [mode, ...items] = process.argv.slice(2);
    if (!['--check', '--merge'].includes(mode)) throw new Error('Choose --check or --merge, followed by number@sha pairs.');
    const candidates = parseCandidates(items.join(' '));
    const api = github();
    const actors = process.env.GITHUB_ACTIONS === 'true'
      ? [process.env.GITHUB_ACTOR, process.env.GITHUB_TRIGGERING_ACTOR]
      : [await api.user()];
    await runQueue(api, candidates, { actors, check: mode === '--check' });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
