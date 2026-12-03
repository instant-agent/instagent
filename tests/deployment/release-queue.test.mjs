import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseCandidates, runQueue } from '../../scripts/cloudflare/release-queue.mjs';

const { repository, branch } = JSON.parse(await readFile(new URL('../../scripts/cloudflare/targets.json', import.meta.url)));
const repo = { full_name: repository };
const main = 'a'.repeat(40);
const first = 'b'.repeat(40);
const second = 'c'.repeat(40);
const mergedFirst = 'd'.repeat(40);
const mergedSecond = 'e'.repeat(40);
const list = parseCandidates(`10@${first},11@${second}`);
const options = { actors: ['Owner'], log() {}, wait(reason) { throw new Error(`Unexpected wait for ${reason}`); } };

function fixture() {
  const state = { main, merged: [], hold: 'clear', history: [] };
  const api = {
    variable: async name => name === 'RELEASE_QUEUE_OWNERS' ? '["owner"]' : state.hold,
    head: async () => state.main,
    compare: async base => ({ merge_base_commit: { sha: base }, behind_by: 0 }),
    pr: async number => ({
      base: { repo, ref: branch }, head: { repo, ref: `q/${number}`, sha: number === '10' ? first : second },
      state: 'open', mergeable_state: 'clean', mergeable: true,
    }),
    runs: async (sha, ref, event) => event === 'workflow_dispatch' ? [] : [{
      id: event === 'push' ? 800 : 900, run_attempt: 2, status: 'completed', conclusion: 'success',
      head_repository: repo, head_branch: ref, head_sha: sha, event,
    }],
    jobs: async run => [
      { name: 'validate', conclusion: 'success' },
      { name: 'deploy', conclusion: run.event === 'pull_request' ? 'skipped' : 'success', steps: [
        { name: 'Publish the verified main revision', conclusion: 'success' }, { name: 'Prepare release status for the release owner' },
      ] },
    ],
    report: async run => {
      state.history.push(`report:${run.head_sha}`);
      return { commit: run.head_sha, status: 'published', targets: [{ name: 'andbot-join', status: 'verified' }] };
    },
    merge: async entry => {
      state.history.push(`merge:${entry.number}`);
      state.merged.push(entry);
      state.main = entry.number === '10' ? mergedFirst : mergedSecond;
      return { merged: true, sha: state.main };
    },
  };
  return { state, api };
}

test('sequence waits for every exact main SHA, including the final merge and a delayed push trigger', async () => {
  const { state, api } = fixture();
  const runs = api.runs;
  let triggered = false;
  api.runs = (sha, ref, event) => sha === mergedFirst && !triggered ? [] : runs(sha, ref, event);
  await runQueue(api, list, { ...options, wait(reason) { assert.match(reason, new RegExp(mergedFirst)); triggered = true; } });
  assert.deepEqual(state.merged, list);
  assert.deepEqual(state.history, [`report:${main}`, 'merge:10', `report:${mergedFirst}`, `report:${mergedFirst}`, 'merge:11', `report:${mergedSecond}`]);
});

test('only an explicit owner and same-repo, pinned, open, ready PRs can merge', async () => {
  const cases = [
    ['unauthorized rerun', () => {}, { actors: ['owner', 'stranger'] }, /authorization/],
    ['fork', pr => { pr.head.repo = { full_name: 'fork/Intercontext' }; }, {}, /repository/],
    ['updated PR', pr => { pr.head.sha = second; }, {}, /changed head/],
    ['release branch', pr => { pr.base.ref = 'release'; }, {}, /base/],
    ['closed PR', pr => { pr.state = 'closed'; }, {}, /closed/],
    ['draft', pr => { pr.draft = true; }, {}, /draft/],
    ['missing review', pr => { pr.mergeable_state = 'blocked'; }, {}, /blocked/],
    ['strict branch policy', pr => { pr.mergeable_state = 'behind'; }, {}, /behind/],
  ];
  for (const [name, mutate, override, message] of cases) {
    const { state, api } = fixture();
    const pr = await api.pr('10');
    mutate(pr);
    api.pr = () => pr;
    await assert.rejects(runQueue(api, list, { ...options, ...override }), message, name);
    assert.equal(state.merged.length, 0, name);
  }
  for (const input of ['', '12', '10@bad', `10@${first},10@${second}`, `0@${first}`]) assert.throws(() => parseCandidates(input));
});

test('when the PR or main changes during checks, recheck before crossing the merge boundary', async () => {
  const { api, state } = fixture();
  const head = api.head;
  let reads = 0;
  api.head = async () => { if (++reads === 2) state.main = second; return head(); };
  await runQueue(api, [list[0]], { ...options, check: true });
  assert.deepEqual(state.history, [`report:${main}`, `report:${second}`]);
  const getPr = api.pr;
  let count = 0;
  api.pr = async number => {
    const pr = await getPr(number);
    if (++count === 2) pr.head.sha = second;
    return pr;
  };
  await assert.rejects(runQueue(api, list, options), /changed head/);
  assert.equal(state.merged.length, 0);
});

test('a green PR on an earlier main cannot be merged or declared eligible', async () => {
  const { api, state } = fixture();
  api.compare = async () => ({ merge_base_commit: { sha: second }, behind_by: 1 });
  for (const check of [true, false]) {
    await assert.rejects(runQueue(api, list, { ...options, check }), /Update the branch, validate it and approve its new SHA/);
  }
  assert.deepEqual(state.merged, []);
});

test('missing, unreadable, active or newly activated staging hold prevents every merge', async () => {
  for (const value of [undefined, '', 'hold', 'unknown']) {
    const { state, api } = fixture();
    state.hold = value;
    await assert.rejects(runQueue(api, list, options), /STAGING_TEST_HOLD/);
    assert.equal(state.merged.length, 0);
  }
  const { state, api } = fixture();
  const report = api.report;
  api.report = run => { state.hold = 'hold'; return report(run); };
  await assert.rejects(runQueue(api, list, options), /STAGING_TEST_HOLD/);
  api.variable = () => { throw new Error('API unavailable'); };
  await assert.rejects(runQueue(api, list, options), /unavailable/);
  assert.deepEqual(state.merged, []);
});

test('a newer successful manual publication of the same SHA repairs a failed push', async () => {
  const { api } = fixture();
  const runs = api.runs;
  api.runs = async (sha, ref, event) => {
    if (event === 'pull_request') return runs(sha, ref, event);
    const [run] = await runs(sha, ref, 'push');
    return [{ ...run, event, id: event === 'push' ? 800 : 801, conclusion: event === 'push' ? 'failure' : 'success' }];
  };
  await runQueue(api, list, { ...options, check: true });
});

test('only validated exact PR head counts, never another successful run or skipped validation', async () => {
  for (const changed of [{ head_sha: second }, { head_branch: 'other' }, { event: 'push' }, { head_repository: { full_name: 'fork/repo' } }, { conclusion: 'failure' }]) {
    const { state, api } = fixture();
    const runs = api.runs;
    api.runs = async (sha, ref, event) => (await runs(sha, ref, event)).map(run => event === 'pull_request' ? { ...run, ...changed } : run);
    await assert.rejects(runQueue(api, [list[0]], options), /validation/);
    assert.equal(state.merged.length, 0);
  }
  const { state, api } = fixture();
  const jobs = api.jobs;
  api.jobs = run => run.event === 'pull_request' ? [{ name: 'validate', conclusion: 'skipped' }] : jobs(run);
  await assert.rejects(runQueue(api, list, options), /validation did not pass/);
  assert.equal(state.merged.length, 0);
});

test('a failed first publication stops the following PR and links the exact attempt and target report', async () => {
  const { state, api } = fixture();
  const runs = api.runs;
  api.runs = async (sha, ref, event) => (await runs(sha, ref, event)).map(run => sha === mergedFirst ? { ...run, conclusion: 'failure' } : run);
  await assert.rejects(runQueue(api, list, options), /failure.*actions\/runs\/800\/attempts\/2.*release-status-800-2/);
  assert.deepEqual(state.merged, [list[0]]);
});

test('a previously merged candidate must still have a successful release before advancing', async () => {
  const { state, api } = fixture();
  const getPr = api.pr;
  api.pr = async number => ({ ...await getPr(number), merged: number === '10', merge_commit_sha: mergedFirst });
  api.report = async run => ({ commit: run.head_sha, status: 'failed', targets: [] });
  await assert.rejects(runQueue(api, list, options), /incomplete/);
  assert.equal(state.merged.length, 0);
});

test('new releases require a current matching report, or an explicit no-targets decision', async () => {
  for (const report of [null, {}, { commit: second, targets: [] }, { commit: main, status: 'published', targets: [] },
    { commit: main, status: 'published', targets: [{ name: 'relay', status: 'failed' }] }, { commit: main, status: 'skipped', targets: [] }]) {
    const { state, api } = fixture();
    api.report = () => report;
    await assert.rejects(runQueue(api, list, options), /artifact|Unexpected release|incomplete/);
    assert.equal(state.merged.length, 0);
  }
  const { state, api } = fixture();
  const jobs = api.jobs;
  api.jobs = async run => {
    const result = await jobs(run);
    result[1].steps[0].conclusion = 'skipped';
    return result;
  };
  api.report = run => ({ commit: run.head_sha, status: 'skipped', targets: [] });
  await runQueue(api, list, { ...options, check: true });
  assert.equal(state.merged.length, 0);
});

test('historical push without artifact requires actual successful validation, deployment and publish step', async () => {
  const { api, state } = fixture();
  api.report = () => null;
  const jobs = api.jobs;
  let skip = '';
  api.jobs = async run => {
    const result = await jobs(run);
    result[1].steps.pop();
    if (skip === 'validate') result[0].conclusion = 'skipped';
    if (skip === 'deploy') result[1].conclusion = 'skipped';
    if (skip === 'publish') result[1].steps[0].conclusion = 'skipped';
    return result;
  };
  await runQueue(api, list, { ...options, check: true });
  for (skip of ['validate', 'deploy', 'publish']) await assert.rejects(runQueue(api, list, options), /Missing release|Deploy job/);
  assert.deepEqual(state.merged, []);
});
