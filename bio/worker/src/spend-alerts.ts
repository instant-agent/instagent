import { createLogger } from "../../../relink-relay/live/observability.js";
const projectLog = createLogger("bio-proxy", "bio/worker/src/spend-alerts.ts");
// Spend alerts (11-23, the user: "每小时不超过200美元的，每天不超过1000美元的告警"): every 10 minutes the model cost in
// usage_log (every call, test rows included: they are paid too) over the last hour and the last 24 hours is checked;
// above SPEND_HOUR_USD (200) or SPEND_DAY_USD (1000) it is an alarm: a "SPEND ALERT" line in Workers Logs and, with
// RESEND_API_KEY and ALERT_TO set, one mail. The same alarm is sent again at most once an hour (hour) or every 6 hours
// (day) while it lasts. An alert, not a cap: nothing is refused. Cost is OpenRouter's own figure or Bedrock's list price.
import { noteSpendDay } from "./model-gateway";

const SPEND_RE_MS = { hour: 3600e3, day: 6 * 3600e3 };
export async function spendCheck(env: any) {
  const db = env.DB;
  if (!db) return;
  const now = Date.now(), lim = { hour: Number(env.SPEND_HOUR_USD) || 200, day: Number(env.SPEND_DAY_USD) || 1000 };
  await db.prepare("CREATE TABLE IF NOT EXISTS spend_alert (kind TEXT PRIMARY KEY, at INTEGER, usd REAL)").run();
  const sum = async (ms: number) => Number((await db.prepare("SELECT COALESCE(SUM(cost), 0) AS c FROM usage_log WHERE at >= ?").bind(now - ms).first())?.c) || 0;
  const spent = { hour: await sum(3600e3), day: await sum(86400e3) };
  // OpenRouter's own total for this key (usage, dollars since the key was made), kept every check in spend_or; the
  // difference over the last hour / day is what the key spent, whoever called. The larger of the two counts alerts.
  if (env.OPENROUTER_API_KEY) {
    try {
      await db.prepare("CREATE TABLE IF NOT EXISTS spend_or (at INTEGER PRIMARY KEY, usd REAL)").run();
      const k: any = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` } }).then((r) => r.ok ? r.json() : null).catch(() => null);
      const total = Number(k?.data?.usage);
      if (Number.isFinite(total)) {
        await db.prepare("INSERT OR REPLACE INTO spend_or (at, usd) VALUES (?, ?)").bind(now, total).run();
        await db.prepare("DELETE FROM spend_or WHERE at < ?").bind(now - 2 * 86400e3).run();
        const back = async (ms: number) => (await db.prepare("SELECT usd FROM spend_or WHERE at >= ? ORDER BY at LIMIT 1").bind(now - ms).first()) as any;
        const h = await back(3600e3), d = await back(86400e3);
        const orHour = h ? total - Number(h.usd) : 0, orDay = d ? total - Number(d.usd) : 0;
        projectLog.log("spend", 31, JSON.stringify({ log_hour: spent.hour, log_day: spent.day, or_hour: orHour, or_day: orDay }));
        spent.hour = Math.max(spent.hour, orHour);
        spent.day = Math.max(spent.day, orDay);
      }
    } catch (e: any) { projectLog.error("spend openrouter", 35, e); }
  }
  // the last 24 hours' figure for the daily hard cap (spendCapped in model-gateway.ts, ported from PR #5 by QiShaoXuan):
  // written every check, read by each isolate at most once a minute; a failure here only means no cap
  try {
    await db.prepare("CREATE TABLE IF NOT EXISTS spend_cap (k TEXT PRIMARY KEY, at INTEGER, usd REAL)").run();
    await db.prepare("INSERT INTO spend_cap (k, at, usd) VALUES ('day', ?, ?) ON CONFLICT(k) DO UPDATE SET at = excluded.at, usd = excluded.usd").bind(now, spent.day).run();
    noteSpendDay(spent.day, now);
  } catch (e: any) { projectLog.error("spend cap write", 43, e); }
  for (const kind of ["hour", "day"] as const) {
    if (spent[kind] < lim[kind]) continue;
    const last = await db.prepare("SELECT at FROM spend_alert WHERE kind = ?").bind(kind).first();
    if (last && now - Number(last.at) < SPEND_RE_MS[kind]) continue;
    const top = (await db.prepare("SELECT model, via, ROUND(SUM(cost), 2) AS usd, COUNT(*) AS calls FROM usage_log WHERE at >= ? GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 5").bind(now - (kind === "hour" ? 3600e3 : 86400e3)).all()).results || [];
    const subject = `and.bot spend alert: $${spent[kind].toFixed(0)} in the last ${kind === "hour" ? "hour" : "24 hours"} (limit $${lim[kind]})`;
    const body = `${subject}\n\nlast hour: $${spent.hour.toFixed(2)}\nlast 24 hours: $${spent.day.toFixed(2)}\n(the larger of bio-proxy's usage log and OpenRouter's own count for its key)\n\nlargest:\n${top.map((r: any) => `  ${r.model} via ${r.via || "-"}: $${r.usd} (${r.calls} calls)`).join("\n")}\n\nFrom bio-proxy usage_log (OpenRouter's own cost, Bedrock at list price). Nothing is refused; this is an alert only.`;
    projectLog.error("SPEND ALERT", 51, JSON.stringify({ kind, spent, lim, top }));
    let sent = false;
    if (env.RESEND_API_KEY && env.ALERT_TO) {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env.ALERT_FROM || "and.bot alerts <alerts@and.bot>", to: String(env.ALERT_TO).split(",").map((x) => x.trim()).filter(Boolean), subject, text: body }),
      }).catch((e) => { projectLog.error("spend alert mail", 58, e); return null; });
      sent = !!r?.ok;
      if (r && !r.ok) projectLog.error("spend alert mail", 60, r.status, (await r.text().catch(() => "")).slice(0, 200));
    }
    await db.prepare("INSERT INTO spend_alert (kind, at, usd) VALUES (?, ?, ?) ON CONFLICT(kind) DO UPDATE SET at = excluded.at, usd = excluded.usd").bind(kind, now, spent[kind]).run();
    projectLog.log("spend alert", 63, kind, spent[kind].toFixed(2), sent ? "mailed" : "logged only");
  }
}
