// The live feed (11-04, the user: "极简livefeed看版。看到用户的 query, 点击, 创造bot, bot matching room 的情况。不同渠道im的
// 激活量。我得看到现场实时的数据日志的处理"): one row per thing that happened, in one object's SQLite (ContactThread
// "_pulse", as the other single objects are), read by GET /admin/pulse and shown by /ops/pulse.
// Rows: msg (what someone wrote; first: their first message ever), tap (a button or chip), join (a contact joined an
// event, via its channel or link), tool (what the harness did with a message), reply (the turn's time), bot (an agent
// built or listed), match (a matching run), card (an answer to a card), room (the matching room, when it runs), err.
// Who is never a number or an address: web visitors by their web id, everyone else by a short hash of the contact.

export const PULSE_KEEP = 1e6;
// one feed per place (11-30, the user: "现在我们的东西就不要写在 Livehouse 里面了…切开一下"): every row carries the node it
// belongs to. A row that names its node (join, bot, match) keeps it; any other row takes the node its person was last
// seen in (pulse_who: a join, or a web turn's page through pulseNode); rows with neither are the relay's own ("").
// Rows from before the split have node NULL and stay on the AIE board, which they were written for.
export const PULSE_AIE = "aie-shanghai-2026";
const NODE_RE = /^[a-z0-9][a-z0-9.:-]{1,60}$/;
export function pulseNodeWhere(node) {
  if (!node || node === "*") return "1 = 1";
  if (node === PULSE_AIE) return `(node IS NULL OR node IN ('${PULSE_AIE}', ''))`;
  return NODE_RE.test(node) ? `node = '${node}'` : "0 = 1";
}
// where the board starts (11-05, the user: "我早上测试的数据有屏蔽掉吗？只放今天的数据，不用 24 小时内的，从两个小时前开始算",
// asked at 09:41): everything before is the morning's tests; the feed, the counts and the channels start here
export const PULSE_START = Date.parse("2026-11-05T07:40:00+08:00");
// open: a paper, poster, session or list someone opened (the relay's /opened)
const KINDS = new Set(["msg", "out", "tap", "join", "tool", "reply", "bot", "match", "card", "room", "err", "entry", "bcast", "conn", "deny", "open"]);

// the apps a row can be from (a join's via, when it names one)
export const PULSE_CHS = ["feishu", "wxkf", "dingtalk", "whatsapp", "imessage", "web"];

export function pulseWho(contact) {
  const c = String(contact || "");
  if (!c) return "";
  if (/^web-/.test(c)) return c.slice(0, 12);
  let x = 2166136261;
  for (const ch of c) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); }
  return "c-" + (x >>> 0).toString(36);
}

// phone numbers, emails and long digit runs never reach the feed
export function pulseText(t, n = 240) {
  return String(t || "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/\+?\d[\d\s-]{6,}\d/g, "[number]").replace(/\s+/g, " ").trim().slice(0, n);
}

// once for a store while its object lives: every event of the relay comes through pulseAdd, and each ran both statements
const READY = new WeakSet();
export function pulseInit(sql) {
  if (READY.has(sql)) return;
  sql.exec("CREATE TABLE IF NOT EXISTS pulse (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, ch TEXT, who TEXT, d TEXT)");
  sql.exec("CREATE INDEX IF NOT EXISTS pulse_at ON pulse(at)");
  if (!sql.exec("PRAGMA table_info(pulse)").toArray().some((c) => c.name === "node")) sql.exec("ALTER TABLE pulse ADD COLUMN node TEXT");
  sql.exec("CREATE INDEX IF NOT EXISTS pulse_node ON pulse(node, at)");
  sql.exec("CREATE TABLE IF NOT EXISTS pulse_who (who TEXT PRIMARY KEY, node TEXT, at INTEGER)");
  // counts kept as rows come in, so a board over tens of thousands of people reads totals, not every row:
  // per node, hour, kind and app; and per node and person (first and last seen, messages, turns, joined)
  sql.exec("CREATE TABLE IF NOT EXISTS pulse_hour (node TEXT, h INTEGER, kind TEXT, ch TEXT, n INTEGER, PRIMARY KEY (node, h, kind, ch))");
  sql.exec("CREATE TABLE IF NOT EXISTS pulse_person (node TEXT, who TEXT, ch TEXT, first_at INTEGER, last_at INTEGER, msgs INTEGER DEFAULT 0, turns INTEGER DEFAULT 0, joined INTEGER DEFAULT 0, PRIMARY KEY (node, who))");
  sql.exec("CREATE TABLE IF NOT EXISTS pulse_meta (k TEXT PRIMARY KEY, v TEXT)");
  if (!sql.exec("SELECT v FROM pulse_meta WHERE k = 'split'").toArray().length) pulseBackfill(sql);
  READY.add(sql);
}

// once, when the split lands: the rows that named their node get it, people get the node they last joined, and their
// earlier rows follow them; the counts are built from what is there
function pulseBackfill(sql) {
  sql.exec("UPDATE pulse SET node = json_extract(d, '$.node') WHERE node IS NULL AND json_extract(d, '$.node') IS NOT NULL");
  sql.exec("INSERT OR REPLACE INTO pulse_who (who, node, at) SELECT who, node, MAX(at) FROM pulse WHERE kind = 'join' AND who <> '' AND node IS NOT NULL GROUP BY who");
  sql.exec(`UPDATE pulse SET node = (SELECT w.node FROM pulse_who w WHERE w.who = pulse.who) WHERE node IS NULL AND who <> '' AND (SELECT w.node FROM pulse_who w WHERE w.who = pulse.who) <> '${PULSE_AIE}'`);
  sql.exec("DELETE FROM pulse_hour"); sql.exec("DELETE FROM pulse_person");
  sql.exec(`INSERT INTO pulse_hour (node, h, kind, ch, n) SELECT COALESCE(node, '${PULSE_AIE}'), at / 3600000, kind, ${CH}, COUNT(*) FROM pulse GROUP BY 1, 2, 3, 4`);
  sql.exec(`INSERT INTO pulse_person (node, who, ch, first_at, last_at, msgs, turns, joined) SELECT COALESCE(node, '${PULSE_AIE}'), who, MIN(${CH}), MIN(at), MAX(at),
    SUM(kind = 'msg'), SUM(kind IN ('msg', 'tap') OR (kind = 'card' AND json_extract(d, '$.tap') = 1)), MAX(kind = 'join') FROM pulse WHERE who <> '' AND kind IN ('msg', 'tap', 'card', 'join', 'entry') GROUP BY 1, 2`);
  sql.exec("INSERT OR REPLACE INTO pulse_meta (k, v) VALUES ('split', ?)", String(Date.now()));
}

// where a person is (a web turn's page says so before the turn): their next rows go to that node's board
export function pulseNode(sql, who, node) {
  const w = String(who || "").slice(0, 40);
  if (!w || !NODE_RE.test(String(node || ""))) return false;
  pulseInit(sql);
  sql.exec("INSERT INTO pulse_who (who, node, at) VALUES (?, ?, ?) ON CONFLICT(who) DO UPDATE SET node = excluded.node, at = excluded.at", w, node, Date.now());
  return true;
}

const chOf = (ch, who) => ch === "web" && /^web-[kfd]/.test(who) ? { k: "wxkf", f: "feishu", d: "dingtalk" }[who[4]] : ch;
export function pulseAdd(sql, e) {
  const { at, kind, ch = "", who = "", ...d } = e || {};
  if (!KINDS.has(kind)) return null;
  pulseInit(sql);
  const t = +at || Date.now(), w = String(who).slice(0, 40), c = String(ch).slice(0, 20);
  let node = NODE_RE.test(String(d.node || "")) ? d.node : "";
  if (node && w && (kind === "join" || kind === "tap")) pulseNode(sql, w, node);
  if (!node && w) node = sql.exec("SELECT node FROM pulse_who WHERE who = ?", w).toArray()[0]?.node || "";
  sql.exec("INSERT INTO pulse (at, kind, ch, who, d, node) VALUES (?, ?, ?, ?, ?, ?)", t, kind, c, w, pulseJson(d), node);
  const n = node || PULSE_AIE, ce = chOf(c, w);
  sql.exec("INSERT INTO pulse_hour (node, h, kind, ch, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(node, h, kind, ch) DO UPDATE SET n = n + 1", n, Math.floor(t / 36e5), kind, ce);
  if (w && ["msg", "tap", "card", "join", "entry"].includes(kind)) {
    const turn = kind === "msg" || kind === "tap" || (kind === "card" && d.tap) ? 1 : 0;
    sql.exec(`INSERT INTO pulse_person (node, who, ch, first_at, last_at, msgs, turns, joined) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(node, who) DO UPDATE SET last_at = excluded.last_at, msgs = msgs + excluded.msgs, turns = turns + excluded.turns, joined = MAX(joined, excluded.joined)`,
      n, w, ce, t, t, kind === "msg" ? 1 : 0, turn, kind === "join" ? 1 : 0);
  }
  const id = sql.exec("SELECT MAX(id) AS i FROM pulse").toArray()[0].i;
  if (id % 500 === 0) sql.exec("DELETE FROM pulse WHERE id <= ?", id - PULSE_KEEP);
  return id;
}

// the app a row came from (11-05): rows written before pulseCh knew IM contacts are "web-" ones say web for WeChat 客服,
// Feishu and DingTalk people; who keeps the letter they were minted with, so the board reads them right
const CH = "(CASE WHEN ch = 'web' AND who LIKE 'web-k%' THEN 'wxkf' WHEN ch = 'web' AND who LIKE 'web-f%' THEN 'feishu' WHEN ch = 'web' AND who LIKE 'web-d%' THEN 'dingtalk' ELSE ch END)";

// since: the last id the page has (0: the newest `limit`); start: nothing before it is shown or counted (PULSE_START)
// q: what people wrote containing these words (each word must be there); who: everything about one person
// pages (11-05, the user: "组合的和实时的都加一下分页吧，可以选每页展示的条数，比如 50 条、100 条、300 条，其他就翻页"):
// offset skips the newer rows, before holds a page still while new rows come in (nothing newer than that id), and
// total is how many rows the view has in all
export function pulseRead(sql, { lite = false, node = "*", since = 0, limit = 200, offset = 0, before = 0, start = PULSE_START, q = "", who = "", only = null, costFrom = 0 } = {}) {
  pulseInit(sql);
  const NF = pulseNodeWhere(node);
  const words = String(q || "").trim().split(/\s+/).filter(Boolean).slice(0, 5).map((w) => `%${w.replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const where = [NF], args = [];
  const from = +start || 0;
  where.push("at >= ?"); args.push(from);
  if (since) { where.push("id > ?"); args.push(since); }
  if (who) { where.push("who = ?"); args.push(String(who).slice(0, 40)); }
  if (Array.isArray(only) && only.length) { where.push(`kind IN (${only.map(() => "?").join(", ")})`); args.push(...only.map(String)); }
  if (words.length) { where.push("kind = 'msg'", ...words.map(() => "d LIKE ? ESCAPE '\\'")); args.push(...words); }
  const all = ` WHERE ${where.join(" AND ")}`, allArgs = [...args];
  if (+before > 0) { where.push("id <= ?"); args.push(+before); }
  const W = ` WHERE ${where.join(" AND ")}`;
  const rows = sql.exec(`SELECT id, at, kind, ${CH} AS ch, who, d FROM pulse${W} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, limit, Math.max(0, Math.floor(+offset || 0))).toArray()
    .map((r) => { let d = {}; try { d = JSON.parse(r.d || "{}"); } catch {} return { ...d, id: r.id, at: r.at, kind: r.kind, ch: r.ch, who: r.who, ...d.id != null ? { ref: d.id } : {} }; });
  if (lite) return { rows, total: sql.exec(`SELECT COUNT(*) AS n FROM pulse${W}`, ...args).toArray()[0]?.n || 0, top: sql.exec(`SELECT MAX(id) AS m FROM pulse${all}`, ...allArgs).toArray()[0]?.m || 0, newer: +before > 0 ? sql.exec(`SELECT COUNT(*) AS n FROM pulse${all} AND id > ?`, ...allArgs, +before).toArray()[0]?.n || 0 : 0 };
  // every count reads this board's node only
  const by = (q, ...a) => sql.exec(q.replace(/FROM pulse WHERE /g, `FROM pulse WHERE ${NF} AND `), ...a).toArray();
  const total = by(`SELECT COUNT(*) AS n FROM pulse${W}`, ...args)[0]?.n || 0;
  // the newest id in the view, and on a page held still how many rows came in after it
  const top = by(`SELECT MAX(id) AS m FROM pulse${all}`, ...allArgs)[0]?.m || 0;
  const newer = +before > 0 ? by(`SELECT COUNT(*) AS n FROM pulse${all} AND id > ?`, ...allArgs, +before)[0]?.n || 0 : 0;
  const kinds = Object.fromEntries(by("SELECT kind, COUNT(*) AS n FROM pulse WHERE at >= ? GROUP BY kind", from).map((r) => [r.kind, r.n]));
  // per channel: people who wrote (distinct), people whose first message ever it was, people who joined the event that way
  const chans = {};
  for (const r of by(`SELECT ${CH} AS ch, COUNT(DISTINCT who) AS n, COUNT(*) AS m FROM pulse WHERE kind = 'msg' AND at >= ? GROUP BY 1`, from)) chans[r.ch || "?"] = { ...chans[r.ch || "?"], active: r.n, msgs: r.m };
  for (const r of by(`SELECT ${CH} AS ch, COUNT(DISTINCT who) AS n FROM pulse WHERE kind = 'msg' AND at >= ? AND d LIKE '%"first":true%' GROUP BY 1`, from)) chans[r.ch || "?"] = { ...chans[r.ch || "?"], new_all: r.n };
  for (const r of by(`SELECT ${CH} AS ch, COUNT(DISTINCT who) AS n FROM pulse WHERE kind = 'join' AND at >= ? AND d NOT LIKE '%"via":"optin"%' GROUP BY 1`, from)) chans[r.ch || "?"] = { ...chans[r.ch || "?"], joined_all: r.n };
  // messages a minute over the last hour, for the sparkline
  const t0 = Date.now() - 36e5, mins = Array(60).fill(0);
  for (const r of by("SELECT at FROM pulse WHERE kind = 'msg' AND at > ?", Math.max(t0, from - 1))) mins[Math.min(59, Math.floor((r.at - t0) / 6e4))]++;
  const first = by("SELECT MIN(at) AS a FROM pulse WHERE at >= ?", from)[0]?.a || null;
  // the live log's numbers (11-06, the user: "入网人数；用户消息 用户点击 Bot节点（都算） 匹配轮次（所有尝试都算）人均token成本
  // 双向匹配率（占所有意图匹配比例） 网页人均对话轮次；IM人均对话轮次"): joined = distinct people who joined the event; attempts =
  // every matching run, the job's and the room's; matched = pairs and tables proposed; both = connections opened (and the
  // mutual ones among them); turns a person = their messages over the people who wrote, on the web and on the apps
  const one = (q, ...a) => by(q, ...a)[0] || {};
  const joined = one("SELECT COUNT(DISTINCT who) AS n FROM pulse WHERE kind = 'join' AND at >= ?", from).n || 0;
  const attempts = one("SELECT COUNT(*) AS n FROM pulse WHERE kind IN ('match', 'room') AND at >= ?", from).n || 0;
  const matched = one("SELECT COALESCE(SUM(CAST(json_extract(d, '$.proposed') AS INTEGER)), 0) AS n FROM pulse WHERE kind IN ('match', 'room') AND at >= ?", from).n || 0;
  const opened = one("SELECT COUNT(*) AS n FROM pulse WHERE kind = 'conn' AND json_extract(d, '$.what') = 'open' AND at >= ?", from).n || 0;
  const mutual = one("SELECT COUNT(*) AS n FROM pulse WHERE kind = 'conn' AND json_extract(d, '$.what') = 'open' AND json_extract(d, '$.mutual') = 1 AND at >= ?", from).n || 0;
  // a turn is anything the person does that the network answers (11-06, the user: "用户点了一下确定，点了一下某个类型，这个也算一轮"):
  // a message, a button or option tapped, a card answered; opening the chat is not a turn
  const TURN = "(kind IN ('msg', 'tap') OR (kind = 'card' AND json_extract(d, '$.tap') = 1))";
  const turns = (web) => { const r = one(`SELECT COUNT(DISTINCT who) AS p, COUNT(*) AS m FROM pulse WHERE ${TURN} AND at >= ? AND who <> '' AND ${CH} ${web ? "=" : "<>"} 'web'`, from); return { people: r.p || 0, msgs: r.m || 0 }; };
  const talkers = one("SELECT COUNT(DISTINCT who) AS n FROM pulse WHERE kind = 'msg' AND at >= ?", from).n || 0;
  // the people over the same time as the model's cost (costFrom: when bio-proxy began keeping it), so cost a person
  // divides like with like
  const costTalkers = costFrom ? one("SELECT COUNT(DISTINCT who) AS n FROM pulse WHERE kind = 'msg' AND at >= ?", +costFrom).n || 0 : talkers;
  // people in the network (11-08, the user: "入网人数加到 597 这个口径比较合理吧"): every contact that tapped or wrote, a web
  // visitor and the IM contact that first showed up on the app they tapped within 5 minutes counted as one person (the
  // retrospective's 815 contacts → 597 people); joined stays the contacts with a join row
  const people = pulsePeople(by, from);
  const metrics = { joined, people, talkers, costTalkers, attempts, matched, opened, mutual, web: turns(true), im: turns(false) };
  return { rows, total, top, newer, kinds, chans, mins, first, metrics, start: from, now: Date.now() };
}

const IM_TAP = { wxkf: ["微信", "WeChat"], imessage: ["iMessage"], whatsapp: ["WhatsApp"], feishu: ["飞书", "Feishu"], dingtalk: ["钉钉", "DingTalk"] };
export function pulsePeople(by, from) {
  const contacts = by("SELECT DISTINCT who FROM pulse WHERE kind IN ('tap', 'msg') AND at >= ? AND who <> ''", from).map((r) => r.who);
  const first = by(`SELECT who, MIN(at) AS at, ${CH} AS ch FROM pulse WHERE at >= ? AND who <> '' AND who NOT LIKE 'web-s%' GROUP BY who`, from);
  const taps = by("SELECT who, at, json_extract(d, '$.what') AS what FROM pulse WHERE kind = 'tap' AND at >= ? AND who LIKE 'web-s%'", from);
  const cands = [];
  for (const t of taps) for (const [ch, keys] of Object.entries(IM_TAP)) {
    if (!keys.some((k) => String(t.what || "").includes(k))) continue;
    for (const f of first) if (f.ch === ch && f.at - t.at >= 0 && f.at - t.at <= 3e5) cands.push([f.at - t.at, t.who, f.who]);
  }
  cands.sort((x, y) => x[0] - y[0]);
  const usedA = new Set(), usedB = new Set();
  for (const [, a, b] of cands) { if (usedA.has(a) || usedB.has(b)) continue; usedA.add(a); usedB.add(b); }
  const seen = new Set(contacts);
  return contacts.length - [...usedB].filter((b) => seen.has(b)).length;
}

// both pages are opened with their own link (…#t=<token>, kept on that device, taken off the address at once); the
// token is the relay's for that page alone (opsToken in index.js: view reads the feed, send reaches people)
export const SHARED_CSS = `
:root{--bg:#fff;--fg:#161616;--mu:#777;--ln:#e6e6e6;--card:#f7f7f7;--ac:#E5342A;--ok:#1a7f37}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#eee;--mu:#999;--ln:#2c2c2c;--card:#1d1d1d;--ok:#4ac26b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 -apple-system,system-ui,"PingFang SC",sans-serif}
main{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:18px;margin:0 0 2px}.sub{color:var(--mu);font-size:12px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:12px 0}
.t{background:var(--card);border:1px solid var(--ln);border-radius:10px;padding:8px 10px}.t b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.t span{color:var(--mu);font-size:12px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid var(--ln)}th{color:var(--mu);font-weight:500}td.n{font-variant-numeric:tabular-nums}
.grid{display:grid;grid-template-columns:1fr;gap:16px}@media(min-width:900px){.grid{grid-template-columns:300px 1fr}}
.f{max-height:70vh;overflow:auto;border:1px solid var(--ln);border-radius:10px}
.r{display:grid;grid-template-columns:62px 74px 104px 1fr;gap:6px;padding:5px 8px;border-bottom:1px solid var(--ln);font-size:13px}
.r .k{font-weight:600}.r .w{color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.r .x{word-break:break-word}
.r.new{animation:fl 2s}@keyframes fl{from{background:rgba(229,52,42,.15)}to{background:transparent}}
.k-say{color:var(--fg)}.k-err{color:var(--ac)}.k-new{color:var(--ok)}.k-match{color:#b46b00}.k-tap,.k-net{color:var(--mu)}.k-out{color:#2f6fdb}
.flt{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.flt button{border:1px solid var(--ln);background:var(--card);color:var(--fg);border-radius:14px;padding:2px 10px;font:inherit;font-size:12px;cursor:pointer}.flt button[aria-pressed=true]{background:var(--fg);color:var(--bg)}
.pg{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0;font-size:12px;color:var(--mu)}
.pg button,.pg select{border:1px solid var(--ln);background:var(--card);color:var(--fg);border-radius:14px;padding:2px 10px;font:inherit;cursor:pointer}
.pg button:disabled{opacity:.4;cursor:default}.pg .sp{flex:1}.pg a{color:var(--ac)}
svg{width:100%;height:40px;display:block}
#key{display:none;margin:40px auto;max-width:360px}#key input{width:100%;padding:8px;font:inherit;border:1px solid var(--ln);border-radius:8px;background:var(--card);color:var(--fg)}
.bc{border:1px solid var(--ln);border-radius:10px;padding:12px;background:var(--card)}.bc textarea{width:100%;min-height:90px;font:inherit;padding:8px;border:1px solid var(--ln);border-radius:8px;background:var(--bg);color:var(--fg);margin:4px 0}
.bc select,.bc button{font:inherit;padding:6px 12px;border:1px solid var(--ln);border-radius:8px;background:var(--bg);color:var(--fg);cursor:pointer}.bc button.go{background:var(--ac);color:#fff;border-color:var(--ac)}.bc pre{white-space:pre-wrap;font-size:13px;color:var(--mu);margin:8px 0 0}
.tabs2{display:flex;gap:6px;margin:10px 0}.tabs2 button{border:1px solid var(--ln);background:var(--card);color:var(--fg);border-radius:8px;padding:4px 14px;font:inherit;cursor:pointer}.tabs2 button[aria-pressed=true]{background:var(--fg);color:var(--bg)}
.g{border:1px solid var(--ln);border-radius:10px;padding:10px 12px;margin:0 0 10px;background:var(--card)}.g .gh{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.g .tp{margin:4px 0}.g table{margin-top:6px}.g details{margin-top:6px;font-size:13px}.g details p{margin:4px 0 8px;white-space:pre-wrap}
.yes{color:var(--ok)}.no{color:var(--ac)}.later{color:#b46b00}
@media(max-width:600px){.r{grid-template-columns:52px 64px 1fr}.r .w{display:none}}`;
export const TOKEN_JS = (scope) => `var SCOPE='${scope}',TOK=null;
(function(){var m=location.hash.match(/t=([A-Za-z0-9_-]{16,})/);if(m){TOK=m[1];try{localStorage.setItem('ops:'+SCOPE,TOK)}catch(e){}history.replaceState(null,'',location.pathname)}else{try{TOK=localStorage.getItem('ops:'+SCOPE)}catch(e){}}})();
function api(path,o){o=o||{};o.headers=Object.assign({'x-ops-token':TOK||''},o.headers||{});return fetch(path,o).then(function(r){if(r.status===401)denied();return r})}
function denied(){try{localStorage.removeItem('ops:'+SCOPE)}catch(e){}TOK=null;document.getElementById('app').hidden=true;var k=document.getElementById('key');k.style.display='block';var i=document.getElementById('k');i.value='';i.focus();
  i.onkeydown=function(e){if(e.key!=='Enter'||!i.value)return;var m=i.value.match(/t=([A-Za-z0-9_-]{16,})/)||[0,i.value.trim()];TOK=m[1];try{localStorage.setItem('ops:'+SCOPE,TOK)}catch(x){}k.style.display='none';start()}}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}`;
export const KEY_BOX = `<div id="key"><p>这个页面要用专用链接打开。也可以把链接或 token 粘在这里，回车：</p><input id="k" type="password" autocomplete="off"></div>`;
export const HEAD = (title) => `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${title}</title>
<style>${SHARED_CSS}</style></head><body><main>`;

export const PULSE_PAGE = `${HEAD("Live house feed")}
<style>
/* the live house (11-06, the user: "字再大两号，加一个这种 EDM 电音的动画，就是那种有跳动感觉的动画"): the title larger, the rest as it was ("字体只要标题变大，别的不变");
   a live mark by the title whose pulse follows the room, faster when more people write (--beat, from the last minutes) */
h1{font-size:34px;display:flex;align-items:center;gap:14px;letter-spacing:.5px}
:root{--beat:.9s}
/* restrained (11-06, the user: "不好看 俗气"): one colour, thin bars, a live dot; the title stays plain */
h1{gap:12px}h1 .tt{font-weight:650}
.live{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;letter-spacing:1.5px;color:var(--ac);border:1px solid var(--ln);border-radius:999px;padding:3px 10px 3px 8px}
.live .dot{position:relative;width:7px;height:7px;border-radius:50%;background:var(--ac)}
.live .dot::after{content:"";position:absolute;inset:0;border-radius:50%;background:var(--ac);animation:ring calc(var(--beat) * 2) ease-out infinite}
@keyframes ring{0%{transform:scale(1);opacity:.55}100%{transform:scale(3);opacity:0}}
.eq{display:inline-flex;align-items:center;gap:3px;height:14px}
.eq i{display:block;width:2px;height:100%;border-radius:1px;background:var(--ac);opacity:.85;transform-origin:center;animation:eqb var(--beat) ease-in-out infinite alternate}
.eq i:nth-child(1){animation-delay:-.2s}.eq i:nth-child(2){animation-delay:-.55s}.eq i:nth-child(3){animation-delay:-.05s}.eq i:nth-child(4){animation-delay:-.4s}.eq i:nth-child(5){animation-delay:-.7s}
@keyframes eqb{0%{transform:scaleY(.25)}100%{transform:scaleY(1)}}
h1.kick .live{border-color:var(--ac)}
.r.new{animation:fl 2s}
@media (prefers-reduced-motion:reduce){.eq i,.live .dot::after{animation:none}}
</style>
${KEY_BOX}
<div id="app" hidden>
<h1><span class="tt">Live house feed</span><span class="live" aria-hidden="true"><span class="dot"></span>LIVE<span class="eq"><i></i><i></i><i></i><i></i><i></i></span></span></h1><div class="sub" id="st"></div>
<div class="tabs2" id="tabs" style="display:none"><button data-t="log" aria-pressed="true">实时日志</button></div>
<div id="tab-links" hidden><div class="sub" id="lsub"></div><div class="tiles" id="ltiles"></div>
<h3 style="font-size:14px;margin:16px 0 6px">发不了的卡片（还没回应，点数字看是哪些账号）</h3><div class="tiles" id="stiles"></div><div id="slist"></div>
<details id="lpeople" style="margin:16px 0 6px"><summary style="font-size:14px;font-weight:600;cursor:pointer" id="lpsum">每个人（本人建的 bot，含建好未确认）</summary><div style="overflow-x:auto"><table id="lrows"></table></div></details>
<h3 style="font-size:14px;margin:16px 0 6px">最近的认识请求和接通</h3><div id="lrecent"></div>
<h3 style="font-size:14px;margin:20px 0 6px">组合记录</h3><div class="sub" id="gs"></div><div class="pg" id="gpg1"></div><div id="groups"></div><div class="pg" id="gpg2"></div><h3 style="font-size:14px;margin:16px 0 6px">房间</h3><div id="rooms"></div></div>
<div id="tab-log">
<div class="tiles" id="tiles"></div>
<svg id="spark" viewBox="0 0 60 40" preserveAspectRatio="none"></svg><div class="sub">最近一小时每分钟消息数</div>
<div class="grid" style="margin-top:12px">
<div><h3 style="font-size:14px;margin:4px 0">渠道</h3><table id="ch"></table></div>
<div><div class="flt" id="flt"></div>
<div class="flt"><input id="q" type="search" placeholder="搜用户说过的话（空格分开多个词）" style="flex:1;min-width:180px;font:inherit;padding:4px 10px;border:1px solid var(--ln);border-radius:14px;background:var(--card);color:var(--fg)"><span id="qi" class="sub"></span></div>
<div class="pg" id="pg1"></div><div class="f" id="feed"></div><div class="pg" id="pg2"></div></div>
</div></div></div>
<script>
${TOKEN_JS("view")}
// pages (11-05, the user: "组合的和实时的都加一下分页吧，可以选每页展示的条数，比如 50 条、100 条、300 条，其他就翻页"): the
// server gives one page of the log at a time (offset, total); away from the first page the page holds still (before =
// the newest id when it was left) and says how many came in since; 组合 pages the groups it read
var ROWS=[],ONLY='',Q='',WHO='',PAGE=1,SIZE=50,ANCHOR=0,TOTAL=0,NEWER=0,SEEN=0,LOADING=0,GPAGE=1,GS=[],ROOMS=[];
try{var sz0=+localStorage.getItem('pulse-size');if([50,100,300].indexOf(sz0)>=0)SIZE=sz0}catch(e){}
// six groups, by who acted: people (what they said, what they tapped), the network (how it answered), newcomers and
// their bots, matching (runs, answers to cards, rooms, the operator's sends), errors
var GROUPS=[['say','用户对话',['msg']],['out','网络回复',['out']],['tap','用户点击',['tap','entry']],['net','网络延迟',['tool','reply']],['new','新人和 bot',['join','bot']],['match','匹配和推送',['match','card','room','bcast','conn']],['err','错误',['err']]];
var GOF={};GROUPS.forEach(function(g){g[2].forEach(function(k){GOF[k]=g})});
var CH={web:'网页',feishu:'飞书',wxkf:'微信客服',dingtalk:'钉钉',whatsapp:'WhatsApp',imessage:'iMessage',email:'邮件',agent:'agent'};
var TOOL={find_people:'找人',ask_person:'问某人的 agent',ask_people:'问几个人',setup_start:'开始建 bot',setup_add:'记下本人资料',setup_finish:'建 bot 完成',setup_confirm:'确认资料',setup_skip:'先不建',setup_relate:'说明链接关系',status:'查 bot 状态',set_reach:'改主动/安静',welcome:'欢迎菜单',answer_network:'回答网络的提问',answer_cards:'回应卡片',show_waiting:'看待处理',show_more:'看更多',knock:'想认识某人',knock_answer:'回应认识请求',tell:'转话',tell_table:'转话给一桌',share_contact:'给联系方式',keep:'存进本人 bot',reply:'直接回答',about_service:'查服务说明',transcript:'查演讲转写',none:'没处理'};
var NODE='';
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function hm(t){var d=new Date(t);return d.toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})}
function line(r){
  if(r.kind==='msg')return (r.first?'🆕 ':'')+esc(r.text);
  if(r.kind==='out'&&r.gone)return esc('↳ 没等到回复就离开了，回复留在对话里，下次打开页面时显示');
  if(r.kind==='out')return '↳ '+esc(r.text);
  if(r.kind==='tap')return esc('点了「'+(r.what||'')+'」');
  if(r.kind==='conn')return esc((CONN[r.what]||r.what)+'：@'+(r.a||'')+(r.what==='knock'?' → @':' · @')+(r.b||'')+(r.mutual?'（双方都想认识）':''));
  if(r.kind==='entry')return '打开了对话';
  if(r.kind==='join')return '进入节点'+(r.via&&!CH[r.via]?'（'+esc(r.via)+'）':'');
  if(r.kind==='tool')return esc((r.tools||[]).map(function(t){return TOOL[t]||t}).join(' → ')+' · '+Math.round((r.ms||0)/100)/10+' 秒');
  if(r.kind==='reply')return esc('IM 回复用时 '+Math.round((r.ms||0)/100)/10+' 秒');
  if(r.kind==='bot')return esc((r.what==='built'?'bot 建好了，等本人确认':'bot 上线')+' · @'+(r.handle||'')+(r.role&&r.role!=='attendee'?' · '+r.role:''));
  if(r.kind==='match')return esc(r.err?'匹配出错：'+r.err:'一轮匹配：'+(r.changed||0)+' 人有变化，提议 '+(r.proposed||0)+' 组，写了 '+(r.cards||0)+' 张卡片 · '+Math.round((r.ms||0)/1000)+' 秒');
  if(r.kind==='card')return esc(({yes:'同意',no:'拒绝',later:'稍后'}[r.act]||r.act)+'了一张卡片');
  if(r.kind==='room')return esc(r.text||JSON.stringify(r).slice(0,200));
  if(r.kind==='bcast')return esc('群发给 '+(r.n||0)+' 人：'+(r.text||''));
  if(r.kind==='err')return esc((r.where||'')+'：'+(r.text||''));
  return esc(r.text||r.what||'');
}
function draw(d){
  var k=d.kinds||{},c=d.chans||{};
  var tot=function(f){return Object.keys(c).reduce(function(s,x){return s+(c[x][f]||0)},0)};
  // the live log's numbers (11-06, the user): who joined, what people did, the bots, every matching try, the model's cost a
  // person, how many matches became a connection both took, and the turns a person on the web and on the apps
  var M=d.metrics||{},U=d.usage||null,pct=function(a,b){return b?Math.round(a/b*1000)/10+'%':'—'},per=function(x){return x&&x.people?Math.round(x.msgs/x.people*10)/10:'—'};
  var money=function(x){return '$'+(x<1?x.toFixed(3):x.toFixed(2))},ok=U&&!U.error,since=ok&&U.from?new Date(U.from).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit'}):'';
  var C=ok?(U.chat||{cost:U.cost,tin:U.tin,tout:U.tout}):null,X=ok?(U.match||{cost:0,tin:0,tout:0}):null,tk=function(x){return Math.round(((x.tin||0)+(x.tout||0))/1000)+'k token'};
  // the model's whole bill since the start (bio-proxy's calls, the earlier ones read back from its logs) over everyone
  // who joined (11-06, the user: "我说的肯定是所有入网人数这个基数啊"); the tokens a person after the money (11-06, the user: "现在不是有人均多少钱吗？后面再加一个 token 量吧"), so a price we
  // cannot work out still shows how much was used
  var N=M.people||M.joined||0,ptk=function(x){var t=((x.tin||0)+(x.tout||0))/N;return t>=1000?Math.round(t/1000)+'k':String(Math.round(t))};
  var costChat=ok&&N?money(C.cost/N)+'<small style="font-size:12px;font-weight:500;color:var(--mu);white-space:nowrap"> · '+ptk(C)+' token</small>':'—',costMatch=ok&&N?money(X.cost/N)+'<small style="font-size:12px;font-weight:500;color:var(--mu);white-space:nowrap"> · '+ptk(X)+' token</small>':'—';
  document.getElementById('tiles').innerHTML=[
    ['入网人数',M.people||M.joined||0,'点过或说过话的人，网页和随后 5 分钟内打开的 IM 算一人；'+(M.joined||0)+' 个联系人加入了大会节点'],['用户消息',k.msg||0,''],['用户点击',(k.tap||0)+(k.entry||0),'按钮、卡片选项、打开对话'],
    ['Bot 节点',(d.members||{}).total||0,''],['匹配轮次',M.attempts||0,'所有尝试：定时匹配和现场即时配对'],
    ['人均 token 成本（对话）',costChat,ok?'对话花费 '+money(C.cost||0)+'（'+tk(C)+'）÷ 入网 '+N+' 人':'还没有用量数据'],
    ['人均 token 成本（匹配）',costMatch,ok?'匹配花费 '+money(X.cost||0)+'（'+tk(X)+'）÷ 入网 '+N+' 人':'还没有用量数据'],
    // 双向匹配率 is left out for now (11-06, the user: 这个先不要放吧): the board's conn rows undercount the pairs
    ['网页人均对话轮次',per(M.web),(M.web||{}).msgs+' 轮（消息和点击）÷ '+(M.web||{}).people+' 人'],['IM 人均对话轮次',per(M.im),(M.im||{}).msgs+' 轮（消息和点击）÷ '+(M.im||{}).people+' 人']
  ].map(function(x){return '<div class="t" title="'+esc(x[2])+'"><b>'+x[1]+'</b><span>'+esc(x[0])+'</span>'+(x[2]?'<small style="display:block;color:var(--mu);font-size:11px;line-height:1.3;margin-top:2px">'+esc(x[2])+'</small>':'')+'</div>'}).join('');
  var m=d.mins||[],mx=Math.max(1,Math.max.apply(null,m));
  // the equalizer's beat: the last five minutes' messages a minute, from slow (quiet) to fast (busy)
  var last=m.slice(-5),rate=last.length?last.reduce(function(s,v){return s+v},0)/last.length:0;document.documentElement.style.setProperty('--beat',Math.max(.22,1.1-rate*.08).toFixed(2)+'s');
  document.getElementById('spark').innerHTML=m.map(function(v,i){var h=v/mx*38;return '<rect x="'+i+'" y="'+(40-h)+'" width=".8" height="'+h+'" fill="#E5342A"/>'}).join('');
  var chs=Object.keys(c).sort(function(a,b){return (c[b].active||0)-(c[a].active||0)});
  document.getElementById('ch').innerHTML='<tr><th>渠道</th><th>在说话</th><th>消息</th><th>第一次来</th><th>进入节点</th></tr>'+chs.map(function(x){var v=c[x];return '<tr><td>'+esc(CH[x]||x)+'</td><td class="n">'+(v.active||0)+'</td><td class="n">'+(v.msgs||0)+'</td><td class="n">'+(v.new_all||0)+'</td><td class="n">'+(v.joined_all||0)+'</td></tr>'}).join('');
  document.getElementById('st').textContent='每 3 秒刷新 · '+hm(d.now)+(d.start?' · 从 '+new Date(d.start).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' 起算（之前是测试）':'');
}
// IM reply times only under 网络延迟: in 全部 each message already has its answer's line
function kindsNow(){var g=GROUPS.filter(function(x){return x[0]===ONLY})[0];return g?g[2]:[].concat.apply([],GROUPS.map(function(x){return x[2]})).filter(function(k){return k!=='reply'})}
// 每页 50 / 100 / 300, the total, and back and forth; drawn again only when it changes (an open menu stays open)
function pager(el,page,pages,total,first,go){
  var h='每页 <select data-a="size">'+[50,100,300].map(function(n){return '<option value="'+n+'"'+(n===SIZE?' selected':'')+'>'+n+' 条</option>'}).join('')+'</select><span>共 '+total+' '+(go===goLog?'条':'个')+'</span><span class="sp"></span>'
    +'<button data-a="first"'+(page<=1?' disabled':'')+'>'+first+'</button><button data-a="prev"'+(page<=1?' disabled':'')+'>‹ 上一页</button><span>第 '+page+' / '+pages+' 页</span><button data-a="next"'+(page>=pages?' disabled':'')+'>下一页 ›</button>';
  if(el._h!==h){el.innerHTML=h;el._h=h}
  el.onchange=function(e){if(e.target.getAttribute('data-a')!=='size')return;SIZE=+e.target.value;try{localStorage.setItem('pulse-size',SIZE)}catch(x){}go(1)};
  el.onclick=function(e){var b=e.target.closest('button');if(!b||b.disabled)return;var a=b.getAttribute('data-a');go(a==='first'?1:a==='prev'?page-1:page+1)};
}
function goLog(p){PAGE=Math.max(1,p);ANCHOR=PAGE>1?(ANCHOR||SEEN):0;document.getElementById('feed').scrollTop=0;load(true)}
function feed(fresh){
  var el=document.getElementById('feed'),list=ROWS;
  var pages=Math.max(1,Math.ceil(TOTAL/SIZE));
  ['pg1','pg2'].forEach(function(id){pager(document.getElementById(id),PAGE,pages,TOTAL,'最新',goLog)});
  var info=document.getElementById('qi'),bits=[];
  if(WHO)bits.push('只看 '+esc(WHO));
  if(Q||WHO)bits.push(TOTAL+' 条 · <a href="#" id="qx">清除</a>');
  if(PAGE>1&&NEWER)bits.push('<a href="#" id="qn">停在这里后又来了 '+NEWER+' 条，回到最新</a>');
  var ih=bits.join(' · ');
  if(info._h!==ih){info.innerHTML=ih;info._h=ih;
    var qx=document.getElementById('qx');if(qx)qx.onclick=function(e){e.preventDefault();Q=WHO='';document.getElementById('q').value='';find()};
    var qn=document.getElementById('qn');if(qn)qn.onclick=function(e){e.preventDefault();goLog(1)}}
  el.innerHTML=list.map(function(r){var g=GOF[r.kind]||['','',[]];return '<div class="r'+(fresh[r.id]?' new':'')+'"><span>'+hm(r.at)+'</span><span class="k k-'+g[0]+'">'+esc(g[1])+'</span><span class="w"'+(r.who?' data-who="'+esc(r.who)+'" title="只看这个人" style="cursor:pointer"':'')+'>'+esc((CH[r.ch]||r.ch||'')+' '+(r.who||''))+'</span><span class="x">'+line(r)+'</span></div>'}).join('')||'<div class="r"><span></span><span></span><span></span><span class="x">还没有记录</span></div>';
}
function filters(){
  var el=document.getElementById('flt');
  el.innerHTML=[['','全部']].concat(GROUPS).map(function(g){return '<button data-k="'+g[0]+'" aria-pressed="'+(g[0]===ONLY)+'">'+esc(g[1])+'</button>'}).join('');
  el.onclick=function(e){var b=e.target.closest('button');if(!b)return;ONLY=b.getAttribute('data-k');filters();find()};
}
// one page of the log as the filters, the search and the page say; jump: a new view, nothing in it marked new
async function load(jump){
  if(!TOK)return;
  var my=++LOADING;
  try{
    var r=await api('/ops/api/pulse?limit='+SIZE+'&offset='+(PAGE-1)*SIZE+'&only='+kindsNow().join(',')+(ANCHOR?'&before='+ANCHOR:'')+'&q='+encodeURIComponent(Q)+'&who='+encodeURIComponent(WHO));
    if(r.status===401||my!==LOADING)return;
    var d=await r.json(),fresh={};
    if(my!==LOADING)return;
    if(!jump&&SEEN)(d.rows||[]).forEach(function(x){if(x.id>SEEN)fresh[x.id]=1});
    // something new: the title kicks for a beat
    if(Object.keys(fresh).length){var h1=document.querySelector('h1');if(h1){h1.classList.add('kick');clearTimeout(h1._k);h1._k=setTimeout(function(){h1.classList.remove('kick')},900)}}
    SEEN=Math.max(jump?0:SEEN,d.top||0);
    ROWS=d.rows||[];TOTAL=d.total||0;NEWER=d.newer||0;
    var pages=Math.max(1,Math.ceil(TOTAL/SIZE));
    if(PAGE>pages&&TOTAL){PAGE=pages;return load(true)}
    draw(d);feed(fresh);
  }catch(e){document.getElementById('st').textContent='连接中断，重试中…'}
}
async function tick(){await load(false);setTimeout(tick,3000)}
// a filter, a search or one person: a new view from its first page, kept up to date with the rest
function find(){PAGE=1;ANCHOR=0;document.getElementById('feed').scrollTop=0;load(true)}
// 组合: the groups the matching proposed, newest first, each with why, every member's card, how it reached them and
// their answer; 房间: the matching room's events once it runs here
var ST={feishu:'飞书已推送',dingtalk:'钉钉已推送',wxkf:'微信客服已推送',whatsapp:'WhatsApp 已推送',imessage:'iMessage 已推送','push:feishu':'飞书已推送','push:dingtalk':'钉钉已推送','push:wxkf':'微信客服已推送','push:whatsapp':'WhatsApp 已推送','push:imessage':'iMessage 已推送',sent:'已送达',held:'放在对话里待看',send:'待发',wait:'排队中',hold:'还没有聊天渠道，存着，绑定后送达',quiet:'安静模式，没发','cap-total':'到上限，没发','no-contact':'没有联系方式','no-text':'没写卡片',seen:'之前见过'};
var ANS={yes:['同意','yes'],no:['拒绝','no'],later:['稍后','later']};
var KIND={pair:'两人',circle:'三人',group:'小组'};
// the 建联 tab (11-05): /ops/api/links, read when it opens and every 30 s while it is open
// (taken off the page for now, 11-06, the user: "建联组合这个tab在livehouse 页面里可以先拿掉"; /ops/api/links still answers)
var CONN={knock:'发出认识请求',open:'接通',decline:'拒绝',later:'以后再说'};
async function links(){
  var r=await api('/ops/api/links');if(!r.ok)return;var d=await r.json(),p=d.people||{},g=d.groups||{},c=d.cards||{},a=d.answers||{},n=d.conns||{};
  document.getElementById('lsub').textContent='最近 3 天的组合 · 认识请求和接通从开始记录时算 · '+hm(d.at);
  document.getElementById('ltiles').innerHTML=[
    ['本人建好 bot（已确认）',p.bots],['建好未确认',p.built],['草稿等待中',p.drafts_waiting],['预置讲者',p.prepared],
    ['组合',g.all],['含 2 个以上真人',g.with_two_real],['卡片推出',c.pushed],['卡片排队（今日上限）',c.waiting],['网页待看',c.web],['安静不推',c.quiet],
    ['卡片上同意',a.yes],['卡片上拒绝',a.no],['两人组双方都同意',g.pairs_both_yes],['认识请求',n.knock],['接通',n.open],['其中双方互相想认识',n.mutual]
  ].map(function(x){return '<div class="t"><b>'+(x[1]||0)+'</b><span>'+esc(x[0])+'</span></div>'}).join('');
  STUCK=d.stuck||{};sdraw();
  var rows=d.rows||[];
  document.getElementById('lpsum').textContent='每个人（本人建的 bot，含建好未确认）· '+rows.length+' 人';
  document.getElementById('lrows').innerHTML='<tr><th>谁</th><th>状态</th><th>收到卡片</th><th>推出</th><th>网页待看</th><th>排队</th><th>同意</th><th>发出请求</th><th>收到请求</th><th>接通</th></tr>'+rows.map(function(x){
    return '<tr><td>'+esc(x.name)+' <span class="sub">@'+esc(x.h)+'</span></td><td class="sub">'+(x.status==='built'?'建好未确认':'已确认')+'</td>'+['cards','pushed','web','waiting','yes','out','in','open'].map(function(k){return '<td class="n">'+(x[k]||'')+'</td>'}).join('')+'</tr>'}).join('');
  document.getElementById('lrecent').innerHTML=(d.recent||[]).map(function(x){return '<div class="r" style="grid-template-columns:150px 1fr"><span>'+esc(new Date(x.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}))+'</span><span class="x">'+esc((CONN[x.what]||x.what)+'：'+x.an+(x.what==='knock'?' → ':' · ')+x.bn+(x.mutual?'（双方都想认识）':''))+'</span></div>'}).join('')||'<div class="sub">还没有记录</div>';
}
// 发不了的卡片: one tile per reason, a tap opens (or closes) the accounts holding them
var STUCK={},SOPEN='',SWHY={wait:['排队中','到了今日或同时展示的上限，名额空出来就发'],hold:['没有聊天渠道','卡片存着，绑定聊天后送达'],'cap-total':['到总上限','这个人收到的卡片已到总数上限，不会再发'],'no-contact':['没有联系方式','没有能送达的渠道'],'no-text':['卡片没写出来','匹配到了但没写成卡片']};
function sdraw(){
  var el=document.getElementById('stiles');
  el.innerHTML=Object.keys(SWHY).map(function(k){var v=STUCK[k]||{cards:0,people:[]};return '<div class="t" data-s="'+k+'" style="cursor:pointer'+(SOPEN===k?';border-color:var(--fg)':'')+'"><b>'+(v.cards||0)+'</b><span>'+esc(SWHY[k][0])+' · '+(v.people||[]).length+' 人</span></div>'}).join('');
  el.onclick=function(e){var t=e.target.closest('[data-s]');if(!t)return;var k=t.getAttribute('data-s');SOPEN=SOPEN===k?'':k;sdraw()};
  var l=document.getElementById('slist');
  if(!SOPEN){l.innerHTML='';return}
  var v=STUCK[SOPEN]||{people:[]};
  l.innerHTML='<div class="g"><div class="sub">'+esc(SWHY[SOPEN][0]+'：'+SWHY[SOPEN][1])+'</div>'+((v.people||[]).length?'<table><tr><th>账号</th><th>卡片</th><th>最早一张</th></tr>'+v.people.map(function(x){return '<tr><td>'+esc(x.name)+' <span class="sub">@'+esc(x.h)+'</span></td><td class="n">'+x.n+'</td><td class="sub">'+(x.since?esc(new Date(x.since).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})):'')+'</td></tr>'}).join('')+'</table>':'<div class="sub">现在没有</div>')+'</div>';
}
function whyText(w){if(!w)return '';if(typeof w==='string')return w;return Object.keys(w).map(function(k){return k+'：'+(typeof w[k]==='string'?w[k]:JSON.stringify(w[k]))}).join('\\n')}
async function groups(){
  var r=await api('/ops/api/groups?limit=2000');if(!r.ok)return;var d=await r.json();GS=d.groups||[];ROOMS=d.rooms||[];gdraw();
}
function goG(p){GPAGE=Math.max(1,p);gdraw();document.getElementById('gs').scrollIntoView({block:'nearest'})}
function gdraw(){
  var gs=GS,pages=Math.max(1,Math.ceil(gs.length/SIZE));GPAGE=Math.min(GPAGE,pages);
  ['gpg1','gpg2'].forEach(function(id){pager(document.getElementById(id),GPAGE,pages,gs.length,'第一页',goG)});
  var d={rooms:ROOMS};
  var ans=0,yes=0;gs.forEach(function(g){g.members.forEach(function(m){if(m.answer){ans++;if(m.answer==='yes')yes++}})});
  document.getElementById('gs').textContent='最近 7 天 '+gs.length+' 个组合 · '+gs.reduce(function(n,g){return n+g.members.length},0)+' 人次 · 回应 '+ans+'（同意 '+yes+'）';
  document.getElementById('groups').innerHTML=gs.slice((GPAGE-1)*SIZE,GPAGE*SIZE).map(function(g){
    return '<div class="g"><div class="gh"><b>'+esc((KIND[g.kind]||g.kind)+' · '+g.members.length+' 人')+'</b><span class="sub">'+(g.at?esc(new Date(g.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})):'')+(g.value!=null?' · 匹配度 '+Number(g.value).toFixed(2):'')+'</span></div>'
      +(g.topic?'<div class="tp">'+esc(g.topic)+'</div>':'')
      +'<table><tr><th>谁</th><th>卡片</th><th>回应</th></tr>'+g.members.map(function(m){var a=ANS[m.answer];return '<tr><td>'+esc(m.name)+(m.aff?' <span class="sub">'+esc(m.aff)+'</span>':'')+' <span class="sub">@'+esc(m.h)+'</span></td><td class="sub">'+esc(ST[m.status]||m.status||'—')+'</td><td'+(a?' class="'+a[1]+'"':' class="sub"')+'>'+(a?a[0]:'还没回')+'</td></tr>'}).join('')+'</table>'
      +(g.why||g.pw?'<details><summary>为什么放在一起</summary><p>'+esc([whyText(g.why),whyText(g.pw)].filter(Boolean).join('\\n\\n'))+'</p></details>':'')
      +(g.members.some(function(m){return m.text})?'<details><summary>每个人收到的卡片</summary>'+g.members.filter(function(m){return m.text}).map(function(m){return '<p><b>'+esc(m.name)+'</b>\\n'+esc(m.text)+'</p>'}).join('')+'</details>':'')
      +'</div>'}).join('')||'<div class="sub">最近 7 天还没有组合</div>';
  document.getElementById('rooms').innerHTML=(d.rooms||[]).map(function(x){return '<div class="r" style="grid-template-columns:150px 1fr"><span>'+esc(new Date(x.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}))+'</span><span class="x">'+line(x)+'</span></div>'}).join('')||'<div class="sub">匹配房间还在测试环境里试，接到线上后它的每次碰撞（谁进来、组了什么、为什么）会出现在这里。</div>';
}
// 建联和组合 (11-06, the user: "建联和组合合一下…组合的记录放在下方…建联的数字放在上方"): one tab, the numbers read every
// 30 s and the groups every 15 s while it is open
var GT=null,GT2=null;
function tab(t){document.querySelectorAll('#tabs button').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-t')===t)});document.getElementById('tab-log').hidden=t!=='log';document.getElementById('tab-links').hidden=t!=='links';clearInterval(GT);clearInterval(GT2);if(t==='links'){links();groups();GT=setInterval(links,30000);GT2=setInterval(groups,15000)}}
function start(){document.getElementById('app').hidden=false;filters();document.getElementById('tabs').onclick=function(e){var b=e.target.closest('button');if(b)tab(b.getAttribute('data-t'))};
  var t=null;document.getElementById('q').oninput=function(e){clearTimeout(t);t=setTimeout(function(){Q=e.target.value.trim();find()},400)};
  document.getElementById('feed').onclick=function(e){var w=e.target.closest('[data-who]');if(!w)return;WHO=w.getAttribute('data-who');ONLY='';filters();find()};
  tick();tab('log')}
if(TOK)start();else denied();
</script></main></body></html>`;

// the operator's sends, on a page of their own (11-04, the user: "信息发布的后台单独放个页面"): write, preview who it
// reaches and how it reads, then send; the sends so far are listed with how far each one is
export const SEND_PAGE = `${HEAD("Send to the network")}
${KEY_BOX}
<div id="app" hidden style="max-width:640px;margin:0 auto">
<h1>发给节点里的人 · <span id="env"></span></h1>
<div class="sub">只发给已经建了 bot、并且有聊天渠道的人（事先建好的讲者和组织者除外），每人在自己的聊天里收到一条，按各自的语言，每分钟 25 人。</div>
<div class="bc" style="margin-top:12px">
<textarea id="bz" placeholder="中文"></textarea><textarea id="be" placeholder="English（可不填；只写一种语言，所有人都收到这一种）"></textarea>
<select id="br"><option value="">所有人</option><option value="attendee">参会者</option><option value="speaker">讲者</option><option value="organizer">组织者</option></select>
<button id="bp">预览</button> <button id="bs" class="go" hidden></button><pre id="bo"></pre>
</div>
<h3 style="font-size:14px;margin:20px 0 6px">发过的</h3><div class="f" id="sent"></div>
</div>
<script>
${TOKEN_JS("send")}
var NODE='';
function hm(t){return new Date(t).toLocaleString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})}
function body(send){var z=document.getElementById('bz').value.trim(),e=document.getElementById('be').value.trim(),r=document.getElementById('br').value;var t=z&&e?{zh:z,en:e}:(z||e);return JSON.stringify({node:NODE,text:t,where:r?{role:r}:{},send:!!send})}
async function bcast(send){
  var o=document.getElementById('bo'),s=document.getElementById('bs');
  if(!document.getElementById('bz').value.trim()&&!document.getElementById('be').value.trim()){o.textContent='先写要发的话';return}
  o.textContent=send?'发送中…':'预览中…';s.disabled=true;
  var r=await api('/ops/api/broadcast',{method:'POST',headers:{'content-type':'application/json'},body:body(send)}),d=await r.json().catch(function(){return{}});
  s.disabled=false;
  if(!r.ok){o.textContent='没成功：'+(d.error||r.status);return}
  if(!send){var by=Object.keys(d.by_role||{}).map(function(k){return k+' '+d.by_role[k]}).join('，');
    o.textContent='会发给 '+d.count+' 人'+(by?'（'+by+'）':'')+'；跳过：事先建好的 '+((d.skipped||{}).preset||[]).length+'，没有聊天渠道 '+((d.skipped||{}).no_contact||[]).length+'\\n\\n他们会看到（中文）：\\n'+((d.looks_like||{}).zh||'')+'\\n\\n（英文）：\\n'+((d.looks_like||{}).en||'');
    s.hidden=!d.count;s.textContent='确认发给 '+d.count+' 人';return}
  s.hidden=true;o.textContent='已排队：'+d.count+' 人，约 '+d.minutes+' 分钟发完';
  document.getElementById('bz').value=document.getElementById('be').value='';
  list();
}
async function list(){
  var r=await api('/ops/api/broadcasts');if(!r.ok)return;var d=await r.json();
  NODE=d.node||NODE;document.getElementById('env').textContent=(d.env||'')+(d.node?' · '+d.node:'');
  document.getElementById('sent').innerHTML=(d.sends||[]).map(function(x){return '<div class="r" style="grid-template-columns:140px 1fr"><span>'+esc(hm(x.at))+'</span><span class="x">'+esc(x.text||'')+'<br><span class="sub">'+(x.stopped?'已停止 · ':x.waiting?'发送中 · ':'发完 · ')+'已发 '+(x.sent||0)+(x.waiting?' · 还剩 '+x.waiting:'')+(x.failed?' · 失败 '+x.failed:'')+'</span></span></div>'}).join('')||'<div class="r"><span class="x sub">还没有发过</span></div>';
  if((d.sends||[]).some(function(x){return x.waiting}))setTimeout(list,10000);
}
function start(){document.getElementById('app').hidden=false;document.getElementById('bp').onclick=function(){bcast(false)};document.getElementById('bs').onclick=function(){bcast(true)};
  document.getElementById('bz').oninput=document.getElementById('be').oninput=document.getElementById('br').onchange=function(){document.getElementById('bs').hidden=true};list()}
if(TOK)start();else denied();
</script></main></body></html>`;

// a row's data as JSON of at most 2000 characters that is still JSON (11-23, audit 3.9: cutting the string made a row
// that broke the whole board's read): long strings are shortened first, then whole fields dropped
function pulseJson(d) {
  let s = JSON.stringify(d ?? {});
  if (s.length <= 2000) return s;
  const o = {};
  for (const [k, v] of Object.entries(d || {})) o[k] = typeof v === "string" ? v.slice(0, 240) : v;
  s = JSON.stringify(o);
  for (const k of Object.keys(o).reverse()) { if (s.length <= 2000) break; delete o[k]; o._cut = true; s = JSON.stringify(o); }
  return s.length <= 2000 ? s : "{}";
}
