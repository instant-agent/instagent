import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import site from '../worker.js';

const { Miniflare } = createRequire(new URL('../../../bio/worker/package.json', import.meta.url))('miniflare');
test('empty public programme and an explicitly imported programme work without member records', async () => {
  const state = await mkdtemp(join(tmpdir(), 'personal-program-'));
  const id = '00000000-0000-0000-0000-000000000002';
  const command = (...args) => execFileSync(process.execPath, ['scripts/standalone/program.mjs', ...args], { env: { ...process.env, PROGRAM_STATE: state }, stdio: 'pipe' });
  async function verify(expected) {
    const mf = new Miniflare({ modules: true, script: '', d1Persist: join(state, 'storage/v3/d1'), d1Databases: { PC: id } });
    const previous = globalThis.caches;
    globalThis.caches = { default: { match: async () => null, put: async () => {} } };
    try {
      const PC = await mf.getD1Database('PC');
      const fetchSite = path => site.fetch(new Request('http://localhost:8884' + path), { PC, INTERCONTEXT_NETWORK: 'off' }, { waitUntil() {} });
      const sessions = await (await fetchSite('/pc/sessions')).json();
      assert.equal(sessions.sessions.length, expected);
      const papers = await (await fetchSite('/pc/papers?q=alpine')).json();
      assert.equal(papers.total, expected);
      assert.equal((await fetchSite('/pc/person/1')).status, 404);
      assert.equal(await PC.prepare('SELECT COUNT(*) FROM person').first('COUNT(*)'), expected);
    } finally { globalThis.caches = previous; await mf.dispose(); }
  }
  try {
    await mkdir(join(state,'site'));
    await writeFile(join(state,'site/wrangler.json'), JSON.stringify({ d1_databases: [{ binding: 'PC', database_id: id }] }));
    command('init');
    await verify(0);
    const database = join(state, 'fiction.sqlite');
    const source = new DatabaseSync(database);
    source.exec(await readFile('scripts/standalone/program.sql', 'utf8'));
    source.exec(`INSERT INTO paper(id,title,venue) VALUES ('100','Fictional Alpine Paper','Sydney');
      INSERT INTO person(id,name) VALUES ('1','Fictional Author'),('2','Unrelated Fictional Person');
      INSERT INTO authorship(paper_id,person_id,pos) VALUES ('100','1',1);
      INSERT INTO session(id,title,venue) VALUES ('sess:example','Fictional Alpine Session','Sydney')`);
    source.close();
    command('import', database);
    await verify(1);
    assert.throws(() => command('import', database));
    await verify(1);
  } finally { await rm(state, { recursive: true, force: true }); }
});
