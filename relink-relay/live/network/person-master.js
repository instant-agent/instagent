// The person master table, kept current (11-29, docs/PERSON-MASTER.md; the user: "先建主键，但先不要删原来的…尽量根据向量的
// 抽取逻辑来设计"). Every write of a person's items to the people index is mirrored into PEOPLE_MASTER under their pid:
// person_item holds the same rows (same ids as their vectors), keyed by pid. A handle the master has not seen gets its own
// person row and handle alias, with the pid the build script would give it (pidOf in pool/person_master.mjs). The people
// index stays the source; a mirror that fails is logged and never fails the write. Bound on staging and production (11-30).

const COLS = ["id", "pid", "dim", "text", "quote", "url", "src_kind", "visibility", "date", "src_hash", "at"];

// the same pid as pool/person_master.mjs pidOf(`handle:<h>`): p + 15 hex of sha256("person|handle:<h>")
export async function pidForHandle(h) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`person|handle:${h}`));
  return "p" + [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 15);
}

export async function resolvePid(env, h, at = Date.now()) {
  const m = env.PEOPLE_MASTER;
  const hit = await m.prepare("SELECT pid FROM person_alias WHERE kind = 'handle' AND value = ?").bind(h).first();
  if (hit?.pid) return hit.pid;
  const pid = await pidForHandle(h);
  await m.batch([
    m.prepare("INSERT INTO person (pid, handle, kinds, updated_at) VALUES (?, ?, 'handle', ?) ON CONFLICT (pid) DO NOTHING").bind(pid, h, at),
    m.prepare("INSERT INTO person_alias (kind, value, pid, at) VALUES ('handle', ?, ?, ?) ON CONFLICT (kind, value) DO NOTHING").bind(h, pid, at),
  ]);
  // another writer may have bound the handle first: whatever the alias says now is the pid
  return (await m.prepare("SELECT pid FROM person_alias WHERE kind = 'handle' AND value = ?").bind(h).first())?.pid || pid;
}

// a handle leaves the master: its items, its alias, and its person row when nothing else names that person
async function dropHandle(m, h) {
  const pid = (await m.prepare("SELECT pid FROM person_alias WHERE kind = 'handle' AND value = ?").bind(h).first())?.pid;
  if (!pid) return { pid: null, items: 0, dropped: true };
  await m.batch([
    m.prepare("DELETE FROM person_item WHERE pid = ?").bind(pid),
    m.prepare("DELETE FROM person_alias WHERE kind = 'handle' AND value = ?").bind(h),
    m.prepare("UPDATE person SET handle = NULL WHERE pid = ? AND handle = ?").bind(pid, h),
    m.prepare("DELETE FROM person WHERE pid = ? AND NOT EXISTS (SELECT 1 FROM person_alias WHERE pid = ?)").bind(pid, pid),
  ]);
  return { pid, items: 0, dropped: true };
}

// replace the person's mirrored items with what the people index holds for them now. Only a confirmed person is in the
// master (people_status.active: they claimed their bot or built it; 11-30, the user: "用户预制上下文…必须得用户创建确认后才
// 引入主表"): a prebuilt bot nobody confirmed, or one whose person left, has nothing there.
export async function mirrorPerson(env, h, log = console) {
  if (!env.PEOPLE_MASTER || !env.PEOPLE_DB || !h) return null;
  try {
    const active = !!(await env.PEOPLE_DB.prepare("SELECT active FROM people_status WHERE handle = ?").bind(h).first())?.active;
    if (!active) return await dropHandle(env.PEOPLE_MASTER, h);
    const rows = (await env.PEOPLE_DB.prepare("SELECT id, dim, text, quote, url, src_kind, visibility, date, src_hash, at FROM people_items WHERE handle = ?").bind(h).all()).results || [];
    const pid = await resolvePid(env, h);
    const m = env.PEOPLE_MASTER, ins = `INSERT INTO person_item (${COLS.join(", ")}) VALUES (${COLS.map(() => "?").join(", ")}) ON CONFLICT (id) DO UPDATE SET ${COLS.slice(1).map((c) => `${c} = excluded.${c}`).join(", ")}`;
    const keep = rows.map((r) => r.id);
    const stmts = [m.prepare("DELETE FROM person_item WHERE pid = ? AND id NOT IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(keep))];
    for (const r of rows) stmts.push(m.prepare(ins).bind(...COLS.map((c) => (c === "pid" ? pid : r[c] ?? null))));
    for (let i = 0; i < stmts.length; i += 50) await m.batch(stmts.slice(i, i + 50));
    return { pid, items: rows.length };
  } catch (e) {
    log.error?.("person master mirror", h, String(e?.message || e).slice(0, 200));
    return null;
  }
}
