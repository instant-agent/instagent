import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../relink-relay/pool/social/report.mjs', import.meta.url));

test('report CLI runs offline with one JSON fixture and separates the exact 90-day window from profile text', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'social-report-'));
  const out = join(tmp, 'out'), file = join(tmp, 'fixture.json'), run_id = 'sample';
  const text = (person_id, platform, kind, chars, posted_at, run = run_id) => ({ person_id, platform, kind, chars, posted_at, run_id: run });
  try {
    await writeFile(file, JSON.stringify({
      run_id,
      roster: [{ person_id: 'p1', tier: 'A', group: 'author' }, { person_id: 'p2', tier: 'A', group: 'author_ali' }, { person_id: 'p3', tier: 'B', group: 'author' }, { person_id: 'p4', tier: 'A', group: 'author' }, { person_id: 'aabcdef', tier: 'portal', group: 'portal' }],
      texts: [text('p1', 'github', 'activity', 100, '2026-08-31T12:00:00Z'), text('p2', 'github', 'activity', 300, '2026-08-31T11:59:59Z'),
        text('p3', 'bluesky', 'post', 80, '2026-11-29T12:00:00Z'), text('aabcdef', 'homepage', 'page', 50, '2026-11-28T12:00:00Z'), text('p2', 'bluesky', 'post', 20, '2026-11-28T12:00:00Z', 'other')],
      images: [{ person_id: 'p1', platform: 'github', run_id, fetched_at: '2026-11-28T12:00:00Z' },
        { person_id: 'p99', platform: 'github', run_id, fetched_at: '2026-11-29T12:00:00Z' },
        { person_id: 'p1', platform: 'github', run_id: 'other', fetched_at: '2026-12-01T12:00:00Z' }],
      statuses: [
        { person_id: 'p3', platform: 'huggingface', url: 'https://huggingface.co/fixture', state: 'failed', reason: 'rate_limited', chars: 0, run_id },
        { person_id: 'p3', platform: 'bluesky', state: 'ok', reason: 'default_avatar', chars: 80, run_id },
        { person_id: 'p3', platform: 'github', url: 'https://github.com/fixture', state: 'failed', reason: 'account_missing', chars: 0, run_id },
        { person_id: 'p4', platform: 'github', url: null, state: 'skipped', reason: 'no_source', chars: 0, run_id },
      ],
    }));
    execFileSync(process.execPath, [script, '--fixture', file, '--out', out], { env: { ...process.env, WRANGLER: '/no/wrangler' } });
    const get = (name) => readFile(join(out, name), 'utf8');
    const summary = JSON.parse(await get('summary.json'));
    assert.equal(summary.people_with_recent_text, 2);
    assert.equal(summary.as_of, '2026-11-29T12:00:00.000Z');
    assert.deepEqual(summary.by_tier.A, {
      all: { people: 3, p10: 20, median: 100, p90: 260 },
      positive: { people: 2, p10: 120, median: 200, p90: 280 },
    });
    assert.equal(summary.by_tier.portal.all.median, 50);
    assert.deepEqual(summary.by_platform.github, {
      all: { people: 3, p10: 20, median: 100, p90: 260 },
      positive: { people: 2, p10: 120, median: 200, p90: 280 },
    });
    assert.equal(summary.by_platform.huggingface.all.people, 1);
    assert.equal(summary.by_platform.huggingface.positive.people, 0);
    assert.equal(summary.overall.all.people, 5);
    assert.equal(summary.overall.positive.people, 4);
    assert.deepEqual(summary.failures, { rate_limited: { total: 1, by_platform: { huggingface: 1 } }, default_avatar: { total: 1, by_platform: { bluesky: 1 } }, account_missing: { total: 1, by_platform: { github: 1 } } });
    assert.equal(await get('with-recent.txt'), 'p1\np3\n');
    assert.equal(await get('without-recent.txt'), 'p2\np4\naabcdef\n');
    const csv = (await get('people.csv')).split('\n').map((row) => row.split(',').map((col) => col.slice(1, -1)));
    assert.equal(csv[1][csv[0].indexOf('github_images')], '1');
    assert.equal(csv[3][csv[0].indexOf('huggingface_reason')], 'rate_limited');
    assert.equal(csv[1][csv[0].indexOf('github_latest_at')], '2026-08-31T12:00:00Z');
  } finally { await rm(tmp, { recursive: true, force: true }); }
});
