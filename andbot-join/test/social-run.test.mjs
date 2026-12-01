import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { main } from '../../relink-relay/pool/social/run.mjs';

const key = 'fixture-reader-key';

test('production enqueue sends the script to ego-browser stdin and keeps its credential in a private temporary file', async () => {
  const output = [], calls = [];
  let keyFile;
  await main(['enqueue', '--env', 'prod', '--run', 'fixture-run', '--batch', '5', '--batches', '1', '--apply'], {
    env: { READER_KEY: key, JOIN_STAGING_ORIGIN: 'https://staging.example' },
    fetcher: () => assert.fail('production used terminal fetch'),
    log: (line) => output.push(line),
    spawn(command, args, options) {
      assert.equal(command, 'ego-browser');
      assert.deepEqual(args, ['nodejs']);
      assert.ok(!options.input.includes(key));
      keyFile = JSON.parse(options.input.match(/readFileSync\((".*?"), 'utf8'\)/)[1]);
      assert.equal(statSync(keyFile).mode & 0o777, 0o600);
      const result = spawnSync(process.execPath, [], { encoding: 'utf8', input: `
        globalThis.fetch = async (url, options) => {
          const { method, headers, body } = options;
          console.log(JSON.stringify({ url, method, keyMatches: headers['x-reader-key'] === ${JSON.stringify(key)}, body: JSON.parse(body) }));
          return Response.json({ queued: 10, pending: 10 });
        };
        ${options.input}
      ` });
      const [request, response] = result.stdout.trim().split('\n');
      calls.push(JSON.parse(request));
      return { status: result.status, stdout: '', stderr: response };
    },
  });
  const [request] = calls;
  assert.equal(request.url, 'https://api.and.bot/join/api/crawl/enqueue');
  assert.equal(request.method, 'POST');
  assert.equal(request.keyMatches, true);
  assert.equal(request.body.run_id, 'fixture-run');
  assert.equal(request.body.person_ids.length, 5);
  assert.equal(existsSync(keyFile), false);
  assert.match(output.join('\n'), /queued=10 pending=10/);
});

test('staging defaults to workers.dev and production dry-run skips key access and the child process', async () => {
  const output = [];
  await main(['status', '--run', 'fixture-run', '--apply'], {
    env: { READER_KEY: key },
    fetcher: async (url) => {
      assert.equal(url, 'https://andbot-join-staging.luckily-app.workers.dev/join/api/crawl/status?run_id=fixture-run');
      return Response.json({ pending: 0 });
    },
    log: (line) => output.push(line),
  });
  await main(['kick', '--env', 'prod'], {
    env: { READER_KEY_FILE: '/fixture/missing' },
    spawn: () => assert.fail('dry-run spawned ego-browser'),
    log: (line) => output.push(line),
  });
  assert.match(output[1], /https:\/\/api\.and\.bot\/join\/api\/crawl\/run/);
  await assert.rejects(main(['enqueue', '--run', 'fixture-run', '--batch', '21']), /1–20/);
});

// 11-30: X first on the 31 people with a verified X link, so enqueue takes a chosen list from the roster
test('enqueue --ids keeps only the chosen roster people, in roster order, and rejects anyone off the roster', async () => {
  const { readFileSync } = await import('node:fs');
  const roster = JSON.parse(readFileSync(new URL('../../relink-relay/pool/social/first500.json', import.meta.url), 'utf8')).map((r) => r.person_id);
  const chosen = [roster[40], roster[3], roster[499], roster[120], roster[7], roster[300]];
  const sent = [];
  await main(['enqueue', '--run', 'fixture-run', '--batch', '5', '--ids', chosen.join(','), '--apply'], {
    env: { READER_KEY: key },
    fetcher: async (url, options) => { sent.push(JSON.parse(options.body).person_ids); return Response.json({ queued: 5, pending: 5 }); },
    log: () => {},
  });
  assert.deepEqual(sent, [[roster[3], roster[7], roster[40], roster[120], roster[300]], [roster[499]]]);
  const output = [];
  await main(['enqueue', '--run', 'fixture-run', '--batch', '5', '--ids', chosen.slice(0, 2).join(' ')], { log: (line) => output.push(line) });
  assert.equal(output.length, 1);
  assert.match(output[0], /1\/1（2 人/);
  await assert.rejects(main(['enqueue', '--run', 'fixture-run', '--ids', 'p999999999999']), /不在名单/);
  await assert.rejects(main(['enqueue', '--run', 'fixture-run', '--ids', '']), /--ids/);
});
