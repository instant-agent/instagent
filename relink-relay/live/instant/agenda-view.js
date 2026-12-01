import { AGENDA_SVC, agendaHM, agendaPick } from "../network/agenda-format.js";
import { PROGRAM } from "../program.js";
import { dtGo } from "./dingtalk.js";

// Build the half-day programme shown in chat. Delivery and timetable reads belong to the caller.
const AG_CMD = /^(?:议程|日程|节目单|agenda|program(?:me)?|schedule)(?:\s+(.{1,40}))?$/i;
export function agendaAsk(text, welcomeQuestions) {
  const t = String(text || "").trim().replace(/[\s?？。.!！]+$/, "");
  if (welcomeQuestions.some((question) => t === question.replace(/[?？]$/, ""))) return { arg: "", zh: /[㐀-鿿]/.test(t) };
  const m = t.match(AG_CMD);
  return m ? { arg: m[1] || "", zh: !/^[a-z]/i.test(t) } : null;
}
const agRoomName = (t, zh) => zh ? t.room || t.room_id : { main: "Main stage", applications: "AI applications breakout" }[t.room_id] || t.room_id || t.room;
const agHalf = (t) => t.start.slice(0, 10) + (+t.start.slice(11, 13) < 13 ? "a" : "p");
const agHalfName = (h, zh) => `${+h.slice(5, 7)}/${+h.slice(8, 10)}${h.endsWith("a") ? (zh ? " 上午" : " AM") : zh ? " 下午" : " PM"}`;
const agCmd = (zh, h, room) => [zh ? "议程" : "agenda", h ? agHalfName(h, zh) : "", room || ""].filter(Boolean).join(" ");
export function agendaView(talks, zh, arg = "", now = Date.now()) {
  const ss = talks.filter((t) => t.status !== "cancelled" && t.start).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (!ss.length) return null;
  const halves = [...new Set(ss.map(agHalf))].sort();
  const a = String(arg).toLowerCase(), dm = a.match(/(\d{1,2})\s*[\/月.-]\s*(\d{1,2})/);
  const day = dm && halves.map((h) => h.slice(0, 10)).find((d) => +d.slice(5, 7) === +dm[1] && +d.slice(8, 10) === +dm[2]);
  const part = /下午|pm|afternoon/.test(a) ? "p" : /上午|am|morning/.test(a) ? "a" : "";
  const on = ss.find((t) => Date.parse(t.end || t.start) > now);
  let half = on ? agHalf(on) : halves[halves.length - 1];
  if (day || part) half = halves.find((h) => h.startsWith(day || half.slice(0, 10)) && (!part || h.endsWith(part))) || halves.find((h) => h.startsWith(day || "~")) || half;
  const inHalf = ss.filter((t) => agHalf(t) === half);
  const rooms = [...new Set(inHalf.map((t) => t.room_id || t.room))];
  const room = rooms.find((r) => r === "main" ? /主会场|main/.test(a) : /分会场|应用|applications|breakout/.test(a)) || "";
  const first = Date.parse(ss[0].start), last = Date.parse(ss[ss.length - 1].end || ss[ss.length - 1].start);
  const sh = agendaHM(new Date(now).toISOString()), d0 = agendaHM(ss[0].start).split(" ")[0];
  const status = now < first ? (zh ? `现在上海 ${sh}，大会 ${d0} 开始` : `Shanghai now ${sh} · starts ${d0}`) : now > last ? (zh ? "大会已结束" : "The event is over") : zh ? `现在上海 ${sh}` : `Shanghai now ${sh}`;
  const who = (t) => {
    const ps = (t.speakers || []).filter((p) => p.role !== "host" || t.speakers.length === 1);
    const nm = (p) => agendaPick(p.name, zh), co = (p) => agendaPick(p.company, zh);
    return ps.length > 2 ? `${ps.slice(0, 2).map(nm).join(zh ? "、" : ", ")}${zh ? ` 等 ${ps.length} 位` : ` +${ps.length - 2}`}` : ps.map((p) => nm(p) + (co(p) ? ` · ${co(p)}` : "")).join(zh ? "，" : ", ");
  };
  // two rooms at once and no room asked for: six of each, a room alone ten (a DingTalk card holds about 5000 characters);
  // a longer list starts at what has not ended, and the rest is one tap away
  const cap = !room && rooms.length > 1 ? 6 : 10;
  const groups = (room ? [room] : rooms).map((r) => {
    const all = inHalf.filter((t) => (t.room_id || t.room) === r && !AGENDA_SVC.has(t.kind));
    const ahead = all.length > cap ? all.filter((t) => Date.parse(t.end || t.start) > now) : all;
    const next = all.find((t) => Date.parse(t.start) > now);
    const rows = ahead.slice(0, cap).map((t) => {
      const live = Date.parse(t.start) <= now && now < Date.parse(t.end || t.start);
      const flag = live ? (zh ? "进行中" : "Now") : t === next ? (zh ? "下一场" : "Next") : "";
      return { t, time: agendaHM(t.start).split(" ")[1], title: zh ? t.title || t.title_en : t.title_en || t.title, who: who(t), flag, tbc: t.status && t.status !== "confirmed",
        ask: zh ? `讲讲「${t.title || t.title_en}」这场` : `What is the session "${t.title_en || t.title}" about?` };
    });
    return { room: r, name: agRoomName(all[0] || inHalf.find((t) => (t.room_id || t.room) === r), zh), rows, more: Math.max(0, ahead.length - rows.length), tap: !room && rooms.length > 1 };
  }).filter((g) => g.rows.length);
  // the other half-days, and the rooms of this one, as taps (each sends its own "议程 …" line)
  const nav = [...rooms.length > 1 ? (room ? [[zh ? "两个会场" : "Both rooms", agCmd(zh, half)]] : rooms.map((r) => [agRoomName(inHalf.find((t) => (t.room_id || t.room) === r), zh), agCmd(zh, half, r === "main" ? (zh ? "主会场" : "main") : zh ? "分会场" : "breakout")])) : [],
    ...halves.filter((h) => h !== half).map((h) => [agHalfName(h, zh), agCmd(zh, h)])];
  return { zh, status, half, halfName: agHalfName(half, zh), groups, nav, url: `${PROGRAM.url}?day=${half.slice(0, 10)}`,
    title: zh ? `议程 · ${agHalfName(half, zh)}` : `Programme · ${agHalfName(half, zh)}`,
    foot: zh ? "点一场问我细节；告诉我你关心什么，我帮你挑该听的。" : "Tap a session to ask about it; tell me what you care about and I will pick the ones to catch." };
}
// the view as lines, for the apps that have no parts of their own (iMessage, WhatsApp) and under a WeChat menu (whose
// text holds 1000 characters: past that the speakers are left out)
export function agendaText(v, tap, bare) {
  const g = v.groups.map((x) => [v.groups.length > 1 || x.more ? `【${x.name}】` : "", ...x.rows.map((r) => `${r.time}  ${r.title}${r.flag ? (v.zh ? `（${r.flag}）` : ` (${r.flag})`) : ""}${r.tbc ? (v.zh ? "（待定）" : " (TBC)") : ""}${r.who && !bare ? `\n        ${r.who}` : ""}`),
    x.more ? (v.zh ? `……还有 ${x.more} 场${x.tap ? "" : "，见官方议程"}` : `…and ${x.more} more${x.tap ? "" : " on the official page"}`) : ""].filter(Boolean).join("\n"));
  const other = v.nav.map(([l, c]) => `「${c}」`).join(v.zh ? " " : " ");
  const out = [`${v.title}\n${v.status}`, ...g, tap ? "" : (v.zh ? `看别的时段或会场，发${other}` : `Other times or rooms: send ${other}`), `${v.zh ? "官方议程" : "Official programme"}：${v.url}`].filter(Boolean).join("\n\n");
  return tap && !bare && out.length > 1e3 ? agendaText(v, tap, true) : out;
}
// DingTalk: one action card, each session a link that asks about it, the other half-days and rooms as its buttons
export function agendaDingtalk(v) {
  const md = (s) => String(s).replace(/[[\]]/g, "");
  const g = v.groups.map((x) => [v.groups.length > 1 || x.more ? `**${x.name}**` : "", ...x.rows.map((r) => `${r.time}  [${md(r.title)}](${dtGo(r.ask)})${r.flag ? ` **${r.flag}**` : ""}${r.tbc ? (v.zh ? " · 待定" : " · TBC") : ""}${r.who ? `  \n<font color="#888888">${md(r.who)}</font>` : ""}`),
    x.more ? (x.tap ? (v.zh ? `还有 ${x.more} 场，点下面「${x.name}」看全部` : `${x.more} more: tap "${x.name}" below`) : v.zh ? `还有 ${x.more} 场，见官方议程` : `${x.more} more on the official page`) : ""].filter(Boolean).join("\n\n"));
  const text = [`### ${v.title}`, `<font color="#888888">${v.status}</font>`, ...g, `<font color="#888888">${v.foot}</font>`].join("\n\n");
  const btns = [...v.nav.slice(0, 4).map(([l, c]) => ({ title: l, actionURL: dtGo(c) })), { title: v.zh ? "官方议程" : "Official page", actionURL: v.url }];
  return { title: v.title, text, btnOrientation: btns.length > 3 ? "0" : "1", btns };
}
// Feishu: one card, each session a row with its ask button, the half-days and rooms as buttons under them
export function agendaFeishu(v) {
  const els = [{ tag: "div", text: { tag: "plain_text", content: v.status } }];
  for (const x of v.groups) {
    if (v.groups.length > 1 || x.more) els.push({ tag: "hr" }, { tag: "div", text: { tag: "lark_md", content: `**${x.name}**` } });
    for (const r of x.rows) els.push({ tag: "div", text: { tag: "lark_md", content: `**${r.time}**  ${r.title}${r.flag ? `  <font color='red'>${r.flag}</font>` : ""}${r.tbc ? (v.zh ? "  · 待定" : "  · TBC") : ""}${r.who ? `\n<font color='grey'>${r.who}</font>` : ""}` },
      extra: { tag: "button", type: "default", text: { tag: "plain_text", content: v.zh ? "\u770B\u8FD9\u573A" : "About it" }, value: { k: "ag", a: r.ask } } });
    if (x.more) els.push({ tag: "note", elements: [{ tag: "plain_text", content: x.tap ? (v.zh ? `还有 ${x.more} 场，点「${x.name}」看全部` : `${x.more} more: tap "${x.name}"`) : v.zh ? `还有 ${x.more} 场，见官方议程` : `${x.more} more on the official page` }] });
  }
  els.push({ tag: "hr" }, { tag: "action", actions: [...v.nav.map(([l, c]) => ({ tag: "button", type: "default", text: { tag: "plain_text", content: l }, value: { k: "ag", a: c } })),
    { tag: "button", type: "default", text: { tag: "plain_text", content: v.zh ? "官方议程 ↗" : "Official page ↗" }, url: v.url }] },
    { tag: "note", elements: [{ tag: "plain_text", content: v.foot }] });
  return { config: { wide_screen_mode: true, enable_forward: true }, header: { title: { tag: "plain_text", content: v.title }, template: "red" }, elements: els };
}
