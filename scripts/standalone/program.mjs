import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const state = resolve(process.env.PROGRAM_STATE || join(root, '.artifacts/standalone'));
const config = JSON.parse(readFileSync(join(state, 'site/wrangler.json')));
const id = config.d1_databases?.find(db => db.binding === 'PC')?.database_id;
if (!id) throw new Error('Local site config needs the PC binding');
const [action, sourcePath] = process.argv.slice(2);
if (!(action === 'init' && !sourcePath || action === 'import' && sourcePath)) {
  throw new Error('Use program.mjs init or program.mjs import <public-program.sqlite>');
}
const { Miniflare } = createRequire(join(root, 'bio/worker/package.json'))('miniflare');
const mf = new Miniflare({ modules: true, script: '', d1Persist: join(state, 'storage/v3/d1'), d1Databases: { PC: id } });
const schema = readFileSync(new URL('program.sql', import.meta.url), 'utf8').split(';').map(s => s.trim()).filter(Boolean);
const tables = ['source', 'paper', 'authorship', 'person', 'session', 'session_item'];
const from = {
  source: "source WHERE id IN ('np26','sched')",
  paper: 'paper',
  authorship: 'authorship WHERE paper_id IN (SELECT id FROM paper)',
  person: 'person WHERE id IN (SELECT person_id FROM authorship JOIN paper ON paper.id=authorship.paper_id)',
  session: 'session',
  session_item: 'session_item WHERE session_id IN (SELECT id FROM session)',
};
async function importCatalog(db) {
  const source = new DatabaseSync(resolve(sourcePath), { readOnly: true });
  const prefix = 'import_' + randomBytes(8).toString('hex') + '_';
  const staged = [];
  try {
    source.exec('PRAGMA trusted_schema=OFF; BEGIN');
    if (await db.prepare('SELECT id FROM program_import LIMIT 1').first()) throw new Error('This catalogue has already been imported');
    for (const table of tables) {
      if (!source.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) throw new Error('Missing public programme table: ' + table);
      const info = await db.prepare('PRAGMA table_info(' + table + ')').all();
      const columns = info.results.map(c => c.name);
      const stage = prefix + table;
      await db.prepare('CREATE TABLE ' + stage + ' AS SELECT * FROM ' + table + ' WHERE 0').run();
      staged.push(stage);
      const insert = db.prepare('INSERT INTO ' + stage + ' VALUES (' + columns.map(() => '?').join(',') + ')');
      const rows = source.prepare('SELECT ' + columns.join(',') + ' FROM ' + from[table]);
      let batch = [];
      for (const row of rows.iterate()) {
        batch.push(insert.bind(...columns.map(column => row[column])));
        if (batch.length >= 300) { await db.batch(batch); batch = []; }
      }
      if (batch.length) await db.batch(batch);
    }
    const visible = [
      'INSERT INTO program_import VALUES (1)',
      ...tables.map(t => 'INSERT INTO ' + t + ' SELECT * FROM ' + prefix + t),
      `INSERT INTO paper_fts SELECT p.id,p.title,coalesce(p.abstract,''),coalesce(p.topic_area || ' ' || p.topic,''),
        coalesce((SELECT group_concat(pe.name,', ') FROM authorship a JOIN person pe ON pe.id=a.person_id WHERE a.paper_id=p.id),'') FROM paper p`,
      "INSERT INTO item_fts(rowid,name,people) SELECT rowid,coalesce(name,''),coalesce(people,'') FROM session_item",
    ];
    // Readers see the original empty catalogue or all newly imported tables and indexes.
    await db.batch(visible.map(s => db.prepare(s)));
  } finally {
    source.close();
    if (staged.length) await db.batch(staged.map(t => db.prepare('DROP TABLE ' + t)));
  }
}
try {
  const db = await mf.getD1Database('PC');
  await db.batch(schema.map(s => db.prepare(s)));
  if (action === 'import') await importCatalog(db);
  const result = await db.prepare('SELECT (SELECT count(*) FROM paper) AS papers,(SELECT count(*) FROM session) AS sessions').first();
  console.log('Local public programme:', result.papers, 'papers,', result.sessions, 'sessions');
} finally {
  await mf.dispose();
}
