// Which day of the event it is, said plainly at the top of what the model reads (11-06, the user: "现在已经是第二天了，
// 免得模型搞错时间"; "昨天的展区今天都还有"): the date and time on the event's own clock, which day of the programme that
// is, and, for AIE Shanghai, that the Expo and every booth stay through both days.
// The clock is the event's (node-config.js `clock`: [hours from UTC, label]); an event in several places (NeurIPS 2026:
// Sydney, Atlanta, Paris, `library.venues`) gets UTC and each venue's own time; one with neither, UTC (11-29: every
// event was told "Shanghai time (UTC+8)", NeurIPS's included).
export const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const md = (k) => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`;
const hm = (d) => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
// the event's clock: [offset in hours, label], or null for one with no single place
export function eventClock(conf) {
  const c = conf?.clock;
  return Array.isArray(c) && Number.isFinite(Number(c[0])) && typeof c[1] === "string" && c[1] ? [Number(c[0]), c[1]] : null;
}
export function eventDayLine(talks, conf, now = Date.now()) {
  const clock = eventClock(conf), off = clock ? clock[0] : 0;
  const day = (ms) => new Date(ms + off * 36e5).toISOString().slice(0, 10), d = new Date(now + off * 36e5);
  const today = day(now);
  const days = [...new Set((talks || []).map((t) => Date.parse(t.start)).filter((x) => !isNaN(x)).map(day))].sort();
  const i = days.indexOf(today), ord = ["one", "two", "three", "four"];
  let where = "";
  if (days.length && today < days[0]) where = ` The event has not started: day one is ${md(days[0])}.`;
  else if (days.length && today > days[days.length - 1]) where = ` The event is over: it ran ${days.map(md).join(" and ")}.`;
  else if (i >= 0) where = ` Today is DAY ${String(ord[i] || i + 1).toUpperCase()} of ${days.length} (${days.map(md).join(" and ")})${i === days.length - 1 && days.length > 1 ? ", the last day" : ""}${i > 0 ? `; yesterday, ${md(days[i - 1])}, was day ${ord[i - 1] || i}, so "today", "now", "this morning" and "this afternoon" mean ${md(today)}, never ${md(days[i - 1])}, and what happened on ${md(days[i - 1])} is "yesterday"` : ""}.`;
  const expo = /^aie-shanghai/.test(conf?.id || "") ? ` The Expo and every booth (all the exhibitors on the venue map) are there on both days${i > 0 ? ": whatever was at the Expo yesterday is still there today; never say a booth or the Expo was only on day one or is gone" : ""}.` : "";
  const at = `${WEEKDAY[d.getUTCDay()]} ${md(today)} ${hm(d)}`;
  if (clock) return `NOW: ${at}, ${clock[1]}.${where}${expo}`;
  const venues = Object.entries(conf?.library?.venues || {}).filter(([, v]) => Array.isArray(v) && Number.isFinite(Number(v[0])) && v[1]);
  const local = venues.map(([, [h, label]]) => { const v = new Date(now + Number(h) * 36e5); return `${label} ${WEEKDAY[v.getUTCDay()]} ${md(v.toISOString())} ${hm(v)}`; });
  return `NOW: ${at} UTC${local.length ? `; ${local.join(", ")}` : ""}.${where}${expo}`;
}
