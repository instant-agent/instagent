// The agenda as a card in the chat: once the information is in, the next days' events show in the conversation, with
// the open slots their hours give, and, until they confirm their slots, the question whether those hours may be opened
// to others. Plain text: every IM shows it; links stay bare.

import { utcToWall } from "./ics.js";
import { placeAt } from "./agenda.js";

const WD = { zh: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const TZN = { "Asia/Shanghai": ["北京时间", "China time"], "America/New_York": ["美东时间", "Eastern"], "America/Los_Angeles": ["美西时间", "Pacific"], "Australia/Sydney": ["悉尼时间", "Sydney"], "UTC": ["UTC", "UTC"] };
const NAMES = { ics: ["日历", "calendar"], luma: ["Luma", "Luma"], luma_ics: ["Luma", "Luma"], google: ["Google 日历", "Google Calendar"], gmail: ["Gmail", "Gmail"], outlook: ["Outlook", "Outlook"] };
const pad = (n) => String(n).padStart(2, "0");
const hm = (w) => `${pad(w.h)}:${pad(w.mi)}`;
const dayKey = (w) => `${w.y}-${w.mo}-${w.d}`;

export function tzName(tz, zh) { const n = TZN[tz]; return n ? n[zh ? 0 : 1] : tz; }

// days: [1..7] Mon=1 → "every day" / "weekdays" / "Mon, Wed" (in the card's language)
export function daysText(days, zh) {
  const d = [...days].sort();
  if (d.length === 7) return zh ? "每天" : "every day";
  if (d.join() === "1,2,3,4,5") return zh ? "工作日" : "weekdays";
  if (d.join() === "6,7") return zh ? "周末" : "weekends";
  return d.map((x) => WD[zh ? "zh" : "en"][x % 7]).join(zh ? "、" : ", ");
}

// s: the vault's snapshot ({events, free, places, tz}); open: openHours; from/to: the days shown
export function agendaCard({ s, open, from, to, lang = "zh", connected = null, link = null, maxEvents = 10, maxFree = 6 }) {
  const zh = lang !== "en";
  const L = (a, b) => (zh ? a : b);
  const wd = WD[zh ? "zh" : "en"];
  const tzOf = (t) => (placeAt(s.places || [], t) || {}).tz || s.tz || "UTC";
  const lines = [];
  if (connected) lines.push(L(`✅ ${(NAMES[connected] || [connected])[0]}连上了`, `✅ ${(NAMES[connected] || [, connected])[1]} connected`), "");
  const tz0 = tzOf(from);
  const days = Math.round((to - from) / 864e5);
  lines.push(L(`接下来 ${days} 天（${tzName(tz0, true)}）`, `Next ${days} days (${tzName(tz0, false)})`));
  const evs = (s.events || []).filter((e) => e.end > from && e.start < to);
  if (!evs.length) lines.push(L("· 没有日程", "· nothing on"));
  let last = "";
  for (const e of evs.slice(0, maxEvents)) {
    const z = tzOf(e.start);
    const a = utcToWall(e.start, e.allDay ? "UTC" : z), b = utcToWall(e.end, z);
    const k = dayKey(a);
    const head = k !== last ? `${a.mo}/${a.d} ${wd[a.wd]} ` : "　　　 ";
    last = k;
    const st = e.status && e.status !== "going" ? L({ pending: " · 待审批", waitlist: " · 候补", declined: " · 未通过" }[e.status] || ` · ${e.status}`, ` · ${e.status}`) : "";
    lines.push(`· ${head}${e.allDay ? L("全天", "all day") : `${hm(a)}–${hm(b)}`}  ${String(e.title || L("（忙）", "(busy)")).slice(0, 40)}${st}`);
  }
  if (evs.length > maxEvents) lines.push(L(`· 还有 ${evs.length - maxEvents} 个`, `· ${evs.length - maxEvents} more`));
  lines.push("");
  const fr = (s.free || []).filter((x) => x[1] > from && x[0] < to).slice(0, maxFree);
  lines.push(L(`空档（${daysText(open.days, true)} ${open.start}–${open.end}${open.confirmed ? "" : "，默认"}）`, `Free (${daysText(open.days, false)} ${open.start}–${open.end}${open.confirmed ? "" : ", default"})`));
  if (!fr.length) lines.push(L("· 这几天没有空档", "· no free time these days"));
  for (const x of fr) { const a = utcToWall(x[0], x[2]), b = utcToWall(x[1], x[2]); lines.push(`· ${a.mo}/${a.d} ${wd[a.wd]} ${hm(a)}–${hm(b)}`); }
  lines.push("");
  if (!open.confirmed) lines.push(L("这些时段可以开放给别人约吗？回「确认」；或者告诉我怎么改，比如「只开放工作日 10 点到 6 点」「周四下午不约」。确认之前，谁都看不到你的空档。", "May these hours be opened for others to book? Reply \"confirm\", or tell me how to change them (\"weekdays 10 to 6 only\", \"not Thursday afternoon\"). Until you confirm, nobody sees your free time."));
  else lines.push(L(`可约时间：${daysText(open.days, true)} ${open.start}–${open.end}。要改就直接告诉我。`, `Open for booking: ${daysText(open.days, false)} ${open.start}–${open.end}. Tell me to change it any time.`));
  if (link) lines.push("", L(`在日历里看和改：${link}`, `See and change it on the calendar: ${link}`));
  return lines.join("\n");
}
