# Release owner merge queue

The release owner selects each same-repository PR and its reviewed 40-character head commit. The queue checks that commit, merges it through GitHub, and waits for its exact `main` release before considering the next PR. It also waits for the final release.

## Set up the repository once

Set these **repository Actions variables** under Settings → Secrets and variables → Actions → Variables.

| Variable | Value | Maintainer |
| --- | --- | --- |
| `RELEASE_QUEUE_OWNERS` | JSON array of authorized GitHub logins, for example `["your-release-owner"]` | Repository administrator |
| `STAGING_TEST_HOLD` | `hold` or `clear` | Staging test coordinator or release owner |

Before a long staging test, set `hold`, coordinate with the release owner, and allow any release already in progress to finish. Set `clear` after testing. The queue reads the variable again immediately before merging. Missing variables and read failures stop it.

Use a single release owner session at a time, including manual merges. Configure strict required checks on `main` for server-side enforcement when another writer moves the base between the final read and the merge. GitHub's merge API atomically checks the expected PR head. The staging variable and base ref are separate reads. Keep the merging identity subject to the repository's branch rules. [GitHub merge API](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request)

## Run as the release owner

Use a trusted checkout of the current `main`, Node 22 or later, and your own authenticated GitHub CLI. The local command uses your existing GitHub permissions. Inspect the PR and copy the full `headRefOid` that you reviewed.

```sh
gh pr view 123 --repo instant-agent/Intercontext --json number,headRefOid,url
reviewed_sha='paste-the-full-reviewed-commit-here'
node scripts/cloudflare/release-queue.mjs --check "123@$reviewed_sha"
node scripts/cloudflare/release-queue.mjs --merge "123@$reviewed_sha"
```

Pass multiple `number@sha` pairs in order, separated by spaces or commas. Check mode assesses each entry against the current main without writing. Merge mode reevaluates each entry after the previous release. When a preceding merge advances main beyond the next candidate, update that PR, wait for its checks, review the new SHA and submit it again. A restarted list recognizes an already merged pinned PR and verifies its release before continuing.

The check requires a successful `validate` job in the trusted Cloudflare workflow for the same head SHA, head repository and PR branch. The head must contain current main, the PR must be open, ready, and clean in GitHub, and the prior main release must have succeeded. A pending run is polled for up to two hours. A failed run stops the queue.

### Optional GitHub Actions entry point

To use **Release owner merge queue → Run workflow**, configure a GitHub environment named `release-queue` with a deployment branch rule allowing only `main`. Store `RELEASE_QUEUE_TOKEN` as an **environment secret** there. Use a fine-grained token for the release identity, scoped to this repository, with Contents write and Pull requests, Actions, and Variables read. Apply the same branch protections as for the local release owner. Select the `main` branch, enter the approved pairs and choose `check` or `merge`. The original actor and anyone rerunning the workflow must both be in the owner list.

The environment credential causes the resulting push to trigger the normal Cloudflare workflow. GitHub suppresses push-triggered workflows for changes made with the default workflow token. The queue needs neither the Cloudflare deployment credential nor the repository's auto-merge toggle. [GitHub workflow triggering](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)

## If a release stops

Open the reported Cloudflare run and attempt. The deploy job summary and the `release-status-<run-id>-<attempt>` artifact show each target's status and recorded deployment/version IDs. An early validation or build failure may have only job logs. A successful publish requires the matching main SHA and verified targets. A documentation-only push must report an explicit skip with zero targets. A historical push predating artifacts is accepted only with successful validation, deployment, and publication steps.

The release owner can retry or manually dispatch the Cloudflare workflow on the affected current main SHA once the cause is resolved. A successful later publication of that same SHA enables resubmission. If recovery requires a code fix, the owner pauses the queue, reviews and tests the recovery PR on the failed main, and handles it through the existing manual release procedure. Confirm its main publication and all affected target statuses before resuming other candidates. A queue timeout or merge-response error also requires checking the PR and main release before resubmission.

Run the local regression suite with `node --test tests/deployment/release-queue.test.mjs`.
