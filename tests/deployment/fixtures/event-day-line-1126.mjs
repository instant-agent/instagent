// relink-relay/live/index.js eventDayLine before 11-29, verbatim: the reference AIE Shanghai's clock line must still match
var WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function eventDayLine(talks, node, now = Date.now()) {
  const day = (ms) => new Date(ms + 8 * 36e5).toISOString().slice(0, 10), d = new Date(now + 8 * 36e5);
  const today = day(now), md = (k) => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`;
  const days = [...new Set((talks || []).map((t) => Date.parse(t.start)).filter((x) => !isNaN(x)).map(day))].sort();
  const i = days.indexOf(today), ord = ["one", "two", "three", "four"];
  let where = "";
  if (days.length && today < days[0]) where = ` The event has not started: day one is ${md(days[0])}.`;
  else if (days.length && today > days[days.length - 1]) where = ` The event is over: it ran ${days.map(md).join(" and ")}.`;
  else if (i >= 0) where = ` Today is DAY ${String(ord[i] || i + 1).toUpperCase()} of ${days.length} (${days.map(md).join(" and ")})${i === days.length - 1 && days.length > 1 ? ", the last day" : ""}${i > 0 ? `; yesterday, ${md(days[i - 1])}, was day ${ord[i - 1] || i}, so "today", "now", "this morning" and "this afternoon" mean ${md(today)}, never ${md(days[i - 1])}, and what happened on ${md(days[i - 1])} is "yesterday"` : ""}.`;
  const expo = /^aie-shanghai/.test(node || "") ? ` The Expo and every booth (all the exhibitors on the venue map) are there on both days${i > 0 ? ": whatever was at the Expo yesterday is still there today; never say a booth or the Expo was only on day one or is gone" : ""}.` : "";
  return `NOW: ${WEEKDAY[d.getUTCDay()]} ${md(today)} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}, Shanghai time (UTC+8).${where}${expo}`;
}
export { eventDayLine };
