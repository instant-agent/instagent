// The event's first hour as a load test (11-02): N made-up attendees build their agents through the web chat of the
// test environment (aie.and.bot with the test code, so every call lands on relink-relay-staging and
// andbot-join-staging), arriving at random over M minutes. Their profile links are LinkedIn, X, Xiaohongshu and TikTok
// addresses that do not exist. The test environment now serves NeurIPS's real users, so its reader is real
// (READER_FAKE = "0", 11-29): set READER_FAKE = "1" on andbot-join-staging for the run, so it opens none of them,
// and back to "0" after.
//
//   node scripts/loadtest/onboard.mjs --n 3 --minutes 1      a smoke run first
//   node scripts/loadtest/onboard.mjs --n 500 --minutes 60   the hour
//
// The test code is read from ~/.config/relink/testenv_code and only ever sent as the x-testenv header. Every message
// goes to <out>/messages.jsonl (who, step, status, ms to the first part and to the end, error); a summary is printed
// each minute and at the end, with the reader queue of the test environment when its status answers.
import { readFileSync, mkdirSync, appendFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg("n", 3)), MINUTES = Number(arg("minutes", 1));
const OUT = arg("out", join(process.cwd(), "loadtest-" + new Date().toISOString().replace(/[:.]/g, "-")));
const SITE = "https://aie.and.bot", NODE = "aie-shanghai-2026";
const CODE = readFileSync(join(homedir(), ".config/relink/testenv_code"), "utf8").trim();
let READER_KEY = ""; try { READER_KEY = readFileSync(join(homedir(), ".config/relink/join_reader_key"), "utf8").trim(); } catch { /* no queue view */ }
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "messages.jsonl");

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SUR = ["王", "李", "张", "刘", "陈", "杨", "赵", "黄", "周", "吴", "徐", "孙", "马", "朱", "胡", "郭", "何", "林", "高", "罗"];
const GIV = ["子涵", "浩然", "雨桐", "思远", "一鸣", "欣怡", "梓萱", "俊杰", "嘉怡", "天佑", "若曦", "明轩", "可馨", "宇航", "诗琪"];
const EN = ["Alex Chen", "Maya Lin", "Sam Rivera", "Priya Nair", "Leo Wang", "Nina Park", "Omar Haddad", "Grace Liu", "Tom Becker", "Yuki Sato"];
const WORK = [["做 Agent 框架", "agent frameworks"], ["做大模型推理优化", "LLM inference"], ["做机器人数据", "robot data"], ["做 AI 编程工具", "AI coding tools"], ["做语音交互", "voice agents"], ["做多模态模型", "multimodal models"], ["做 AI 产品", "AI products"], ["做向量数据库", "vector databases"]];
const WANT = [["想认识做 RAG 的人", "I'd like to meet people working on RAG"], ["想找投资人聊聊", "looking to talk with investors"], ["想招几个工程师", "hiring engineers"], ["想认识做评测的团队", "want to meet eval teams"], ["想找合作伙伴", "looking for partners"]];

function persona(i) {
  const zh = Math.random() < 0.8, id = `lt${Date.now().toString(36)}${i.toString(36)}`;
  const name = zh ? pick(SUR) + pick(GIV) : pick(EN);
  const links = [];
  if (Math.random() < 0.6) links.push(`https://www.linkedin.com/in/${id}/`);
  if (Math.random() < 0.3) links.push(`https://x.com/${id}`);
  if (zh && Math.random() < 0.2) links.push(`https://www.xiaohongshu.com/user/profile/${id}abcdef0123`);
  if (Math.random() < 0.1) links.push(`https://www.tiktok.com/@${id}`);
  const [wz, we] = pick(WORK), [gz, ge] = pick(WANT);
  return { i, zh, name, links, steps: zh
    ? ["你好", "1", `我叫${name}`, `我在${pick(["一家创业公司", "大厂", "实验室", "高校"])}${wz}。${links.join(" ")}`, gz, "就这些了"]
    : ["Hi", "1", `I'm ${name}`, `I work on ${we} at a ${pick(["startup", "big tech company", "lab"])}. ${links.join(" ")}`, ge, "that's all"] };
}

const stats = { sent: 0, ok: 0, err: {}, first: [], total: [], started: 0, done: 0 };
async function session() {
  const r = await fetch(SITE + "/api/identity/session", { method: "POST", headers: { "content-type": "application/json", "x-andbot-request": "1", origin: SITE, "x-testenv": CODE }, body: "{}" });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  const s = await r.json().catch(() => null);
  if (!r.ok || !s?.ok || !s.principal) throw new Error(`session ${r.status} ${s?.error || ""}`.trim());
  return { cookie, contact: s.principal.contact };
}
async function say(p, sess, step, text) {
  const t0 = Date.now(); let first = 0, status = 0, error = "", reply = ""; const events = [];
  try {
    const r = await fetch(SITE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", accept: "application/x-ndjson", "x-andbot-request": "1", origin: SITE, "x-testenv": CODE, cookie: sess.cookie },
      body: JSON.stringify({ contact: sess.contact, text, stream: true, lang: p.zh ? "zh-Hans" : "en", node: NODE }), signal: AbortSignal.timeout(180000) });
    status = r.status;
    if (!r.ok) error = (await r.text().catch(() => "")).slice(0, 120) || `HTTP ${r.status}`;
    else {
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const c = await rd.read(); if (c.done) break;
        buf += dec.decode(c.value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop();
        for (const l of lines) {
          if (!l.trim()) continue; let m; try { m = JSON.parse(l); } catch { continue; }
          events.push(m.type === "part" ? "part" : JSON.stringify(m).slice(0, 200));
          if (m.type === "part" && m.text && !first) first = Date.now() - t0;
          if (m.type === "part" && m.text) reply += m.text + "\n";
          if (m.type === "reply") reply = reply || m.reply || "";
          if (m.type === "error") error = String(m.error || "stream error");
        }
      }
      if (!reply && !error) error = "empty";
    }
  } catch (e) { error = String(e?.name === "TimeoutError" ? "timeout 180s" : e?.message || e).slice(0, 120); }
  const ms = Date.now() - t0;
  stats.sent++;
  if (error) stats.err[error.slice(0, 60)] = (stats.err[error.slice(0, 60)] || 0) + 1;
  else { stats.ok++; stats.first.push(first || ms); stats.total.push(ms); }
  appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), who: p.i, contact: sess.contact, step, text, status, firstMs: first, ms, error, reply: reply.slice(0, 300), ...error ? { events } : {} }) + "\n");
  return !error;
}
async function attendee(p) {
  stats.started++;
  let sess;
  try { sess = await session(); } catch (e) { stats.err[String(e.message).slice(0, 60)] = (stats.err[String(e.message).slice(0, 60)] || 0) + 1; appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), who: p.i, step: -1, error: String(e.message) }) + "\n"); return; }
  for (let s = 0; s < p.steps.length; s++) {
    await say(p, sess, s, p.steps[s]);
    await sleep(8000 + Math.random() * 17000);  // reading the reply and typing
  }
  stats.done++;
}

const q = (a, x) => { if (!a.length) return 0; const b = [...a].sort((m, n) => m - n); return b[Math.min(b.length - 1, Math.floor(x * b.length))]; };
async function queue() {
  if (!READER_KEY) return null;
  try { const r = await fetch(SITE + "/join/api/reader/status", { headers: { "x-reader-key": READER_KEY, cookie: "aie_env=test" } }); return r.ok ? await r.json() : { status: r.status }; } catch { return null; }
}
async function report(final) {
  const qs = await queue();
  const line = { at: new Date().toISOString(), started: stats.started, done: stats.done, sent: stats.sent, ok: stats.ok, errors: stats.err,
    firstP50: q(stats.first, 0.5), firstP95: q(stats.first, 0.95), totalP50: q(stats.total, 0.5), totalP95: q(stats.total, 0.95), totalMax: q(stats.total, 1),
    reader: qs && qs.waiting !== undefined ? { queued: qs.queued, waiting: qs.waiting, dropped: qs.dropped, paused: qs.paused } : qs };
  console.log(JSON.stringify(line));
  appendFileSync(join(OUT, "summary.jsonl"), JSON.stringify(line) + "\n");
  if (final) writeFileSync(join(OUT, "final.json"), JSON.stringify(line, null, 1));
}

console.log(`load test: ${N} attendees over ${MINUTES} min -> ${OUT}`);
const arrivals = Array.from({ length: N }, () => Math.random() * MINUTES * 60e3).sort((a, b) => a - b);
const tick = setInterval(() => report(false), 60e3);
const t0 = Date.now();
await Promise.all(arrivals.map(async (at, i) => { await sleep(at - (Date.now() - t0)); await attendee(persona(i)); }));
clearInterval(tick);
await report(true);
