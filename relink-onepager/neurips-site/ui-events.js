import { checkRules, KINDS, PAGES, RULES } from "./site/ui-map.js";

const DAY_MS = 864e5;
export const LIMITS = Object.freeze({ bytes: 16384, events: 40, props: 512, skewMs: DAY_MS });
const ID = /^[a-z0-9-]{6,40}$/;
const TOKEN_HASH = /^[a-f0-9]{16}$/;
const PROP_TEXT = /^[A-Za-z0-9_.:@/+-]{1,64}$/;
const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;
const LENGTH_BUCKETS = new Set(["0", "1-20", "21-100", "100+"]);
const CLOSE_VIA = new Set(["click", "esc", "backdrop"]);
const encoder = new TextEncoder();
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const matches = (value, pattern) => typeof value === "string" && pattern.test(value);

const errors = checkRules(RULES);
if (errors.length) throw new Error(`Invalid UI event registry: ${errors.join("; ")}`);
const rulesByEvent = new Map();
for (const rule of RULES) {
  if (!rulesByEvent.has(rule.ev)) rulesByEvent.set(rule.ev, []);
  rulesByEvent.get(rule.ev).push(rule);
}

function validProp(source, value, pattern) {
  const text = typeof value === "string";
  if (text && !PROP_TEXT.test(value)) return false;
  if (pattern instanceof RegExp && !matches(value, pattern)) return false;
  if (source === "len") return LENGTH_BUCKETS.has(value);
  if (source === "via") return CLOSE_VIA.has(value);
  if (source === "host") return text && HOSTNAME.test(value);
  if (source === "checked" || source === "open") return typeof value === "boolean";
  if (source === "aria-expanded") return typeof value === "boolean" || value === "true" || value === "false";
  if (source === "index") return Number.isSafeInteger(value) && value >= 0;
  if (source === "value") return Number.isFinite(value);
  return text || Number.isFinite(value) || typeof value === "boolean";
}

function unmappedProps(input) {
  if (!isRecord(input)) return {};
  const props = {};
  if (matches(input.tag, /^[a-z][a-z0-9-]{0,63}$/i)) props.tag = input.tag.toLowerCase();
  if (typeof input.attrs === "string" && input.attrs.length <= 200) {
    const attrs = input.attrs.split(",").filter((attr) => /^(?:data-[a-z0-9_-]+|role|type)$/.test(attr));
    props.attrs = [...new Set(attrs)].sort().join(",");
  }
  if (matches(input.region, /^[\w-]{1,40}$/)) props.region = input.region;
  return props;
}

export function serializedProps(props) {
  if (!Object.keys(props).length) return null;
  const json = JSON.stringify(props);
  return encoder.encode(json).length <= LIMITS.props ? json : null;
}

export function parseBatch(body, meta) {
  if (body?.v !== 1 || !PAGES.includes(body.page) || !matches(body.vid, ID)
    || !matches(body.sid, ID) || !Array.isArray(body.ev)) return [];
  const common = {
    rts: meta.now,
    site: "neurip",
    env: meta.env,
    page: body.page,
    vid: body.vid,
    sid: body.sid,
    inv: meta.inv ?? null,
    host: meta.host ?? null,
    dev: meta.dev ?? null,
    cc: meta.cc ?? null,
    lang: matches(body.lang, /^(?:zh|en)(?:-[a-z0-9]{2,8})*$/i) ? body.lang.slice(0, 2).toLowerCase() : null,
    ver: matches(body.ver, /^[a-f0-9]{1,40}$/) ? body.ver : null,
  };
  const rows = [];
  for (const event of body.ev.slice(0, LIMITS.events)) {
    if (!isRecord(event)) continue;
    const { e: ev, k: kind, t: cts, s: seq, tg, p: input } = event;
    if (!Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(cts)
      || Math.abs(cts - meta.now) >= LIMITS.skewMs) continue;
    if (ev === "ui.unmapped") {
      if (kind != null && !KINDS.includes(kind)) continue;
      rows.push({ ...common, cts, ev, kind: "unmapped", tgt: null, props: serializedProps(unmappedProps(input)), seq });
      continue;
    }
    const rules = rulesByEvent.get(ev)?.filter((rule) => (rule.kind ?? "click") === kind);
    if (!rules?.length) continue;
    const props = {};
    let tgt = null;
    for (const rule of rules) {
      if (typeof tg === "string" && tg.length <= 64 && rule.tgt?.[1].test(tg)) tgt = tg;
      if (!isRecord(input)) continue;
      for (const [field, source] of Object.entries(rule.keep ?? {})) {
        if (Object.hasOwn(input, field) && validProp(source, input[field], rule.patterns?.[field])) props[field] = input[field];
      }
    }
    rows.push({ ...common, cts, ev, kind, tgt, props: serializedProps(props), seq });
  }
  return rows;
}

export async function readUiBody(req) {
  if (Number(req.headers.get("content-length")) > LIMITS.bytes) return { tooLarge: true };
  if (!req.body) return {};
  const reader = req.body.getReader();
  const bytes = new Uint8Array(LIMITS.bytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > LIMITS.bytes) {
        void reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    return { body: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size))) };
  } catch {
    return {};
  } finally {
    reader.releaseLock();
  }
}

const ipCounts = new Map();
let ipMinute;
export function limitUiRows(ip, rows, now) {
  if (!rows.length) return rows;
  const minute = Math.floor(now / 60000);
  if (minute !== ipMinute) {
    ipMinute = minute;
    ipCounts.clear();
  }
  if (ipCounts.size >= 5000 && !ipCounts.has(ip)) return [];
  const count = ipCounts.get(ip) ?? 0;
  const allowed = Math.min(600 - count, rows.length);
  ipCounts.set(ip, count + allowed);
  return rows.slice(0, allowed);
}

const COLUMNS = "rts cts site env page ev kind tgt props vid sid seq inv host dev cc lang ver".split(" ");
const INSERT_ROWS = `INSERT OR IGNORE INTO ui_events (${COLUMNS.join(", ")})
  SELECT ${COLUMNS.map((column) => `value ->> '$.${column}'`).join(", ")} FROM json_each(?)`;

export async function writeRows(db, rows) {
  if (!rows.length) return;
  // One bound JSON array keeps 40 rows in one statement within D1's bind limit.
  const result = await db.prepare(INSERT_ROWS).bind(JSON.stringify(rows)).run();
  if (result.success === false) throw new Error("UI event insert failed");
}

const utcDay = (time) => new Date(time).toISOString().slice(0, 10);
const PRUNE_BATCH = 10000;
const PRUNE_MAX_BATCHES = 50;

export async function rollupAndPrune(db, now) {
  const end = Math.floor(now / DAY_MS) * DAY_MS;
  const start = end - DAY_MS;
  const rollup = await db.prepare(`
    INSERT INTO ui_daily (day, site, env, page, ev, n, users, invs)
    SELECT ?1, site, env, page, ev, COUNT(*), COUNT(DISTINCT vid), COUNT(DISTINCT inv)
    FROM ui_events WHERE rts >= ?2 AND rts < ?3 GROUP BY site, env, page, ev
    ON CONFLICT(day, site, env, page, ev) DO UPDATE
    SET n = excluded.n, users = excluded.users, invs = excluded.invs
  `).bind(utcDay(start), start, end).run();
  if (rollup.success === false) throw new Error("UI event rollup failed");

  const prune = db.prepare(`
    DELETE FROM ui_events WHERE id IN (
      SELECT id FROM ui_events WHERE rts < ?1 ORDER BY rts, id LIMIT ?2
    )
  `).bind(now - 45 * DAY_MS, PRUNE_BATCH);
  for (let batch = 0; batch < PRUNE_MAX_BATCHES; batch++) {
    const result = await prune.run();
    if (result.success === false) throw new Error("UI event prune failed");
    if (result.meta.changes < PRUNE_BATCH) break;
  }
}

function validDay(day) {
  return matches(day, /^\d{4}-\d{2}-\d{2}$/)
    && Number.isFinite(Date.parse(day)) && utcDay(Date.parse(day)) === day;
}

async function rowsOf(db, sql, ...bindings) {
  const result = await db.prepare(sql).bind(...bindings).all();
  if (result.success === false) throw new Error("UI event report query failed");
  return result.results;
}

async function readFunnel(db, opensDb, since) {
  const opens = await rowsOf(opensDb, `
    SELECT tok, first_chat, confirmed FROM invite_opens WHERE first_open >= ?
  `, since);
  const report = { opened: opens.length, clicked: 0, agenda: 0, chatted: 0, confirmed: 0 };
  // Pass cohorts by token in bounded groups, so the event query can use the invite index.
  const batchSize = 500;
  for (let i = 0; i < opens.length; i += batchSize) {
    const tokens = opens.slice(i, i + batchSize).map((row) => row.tok);
    const clicks = await rowsOf(db, `
      SELECT MAX(ev GLOB 'agenda.*') AS agenda FROM ui_events
      WHERE inv IN (SELECT value FROM json_each(?)) GROUP BY inv
    `, JSON.stringify(tokens));
    report.clicked += clicks.length;
    for (const click of clicks) report.agenda += click.agenda;
  }
  for (const open of opens) {
    report.chatted += Number(open.first_chat != null);
    report.confirmed += Number(open.confirmed != null);
  }
  return report;
}

export async function readReport(db, opensDb, q) {
  const view = q.get("view") ?? "daily";
  if (view === "daily") {
    const since = q.get("since") ?? utcDay(Date.now() - DAY_MS);
    if (!validDay(since)) return null;
    return { rows: await rowsOf(db, `
      SELECT day, site, env, page, ev, n, users, invs FROM ui_daily
      WHERE day >= ? ORDER BY n DESC, day DESC, site, env, page, ev
    `, since) };
  }
  if (view === "unmapped") {
    const days = Number(q.get("days") ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 45) return null;
    return { rows: await rowsOf(db, `
      SELECT props ->> '$.tag' AS tag, props ->> '$.attrs' AS attrs, props ->> '$.region' AS region, COUNT(*) AS n
      FROM ui_events WHERE ev = 'ui.unmapped' AND rts >= ?
      GROUP BY tag, attrs, region ORDER BY n DESC, tag, attrs, region
    `, Date.now() - days * DAY_MS) };
  }
  if (view === "funnel") {
    const since = q.get("since") ?? "1970-01-01";
    if (!validDay(since)) return null;
    return readFunnel(db, opensDb, since);
  }
  if (view === "session") {
    const inv = q.get("inv");
    if (!matches(inv, TOKEN_HASH)) return null;
    const rows = await rowsOf(db, `
      SELECT ev, cts FROM (
        SELECT id, ev, cts FROM ui_events WHERE inv = ? ORDER BY rts DESC, id DESC LIMIT 200
      ) ORDER BY cts, id
    `, inv);
    return { rows };
  }
  return null;
}
