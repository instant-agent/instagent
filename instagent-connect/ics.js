// iCalendar in and out (RFC 5545), only what calendars people paste actually use: VEVENT with DTSTART/DTEND/DURATION,
// TZID or UTC or all-day dates, RRULE (DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY),
// EXDATE, RECURRENCE-ID overrides, STATUS:CANCELLED and TRANSP:TRANSPARENT. Everything is stored as UTC milliseconds.

export const MIN = 6e4, HOUR = 36e5, DAY = 864e5;

// Outlook publishes Windows zone names; the ones NeurIPS people are likely to have
const WINDOWS_TZ = {
  "Pacific Standard Time": "America/Los_Angeles", "Mountain Standard Time": "America/Denver",
  "Central Standard Time": "America/Chicago", "Eastern Standard Time": "America/New_York",
  "GMT Standard Time": "Europe/London", "W. Europe Standard Time": "Europe/Berlin", "Romance Standard Time": "Europe/Paris",
  "Central Europe Standard Time": "Europe/Budapest", "China Standard Time": "Asia/Shanghai", "Taipei Standard Time": "Asia/Taipei",
  "Tokyo Standard Time": "Asia/Tokyo", "Korea Standard Time": "Asia/Seoul", "Singapore Standard Time": "Asia/Singapore",
  "India Standard Time": "Asia/Kolkata", "AUS Eastern Standard Time": "Australia/Sydney", "Israel Standard Time": "Asia/Jerusalem",
  "UTC": "UTC", "Coordinated Universal Time": "UTC",
};

export function zoneName(tz) {
  const z = String(tz || "").replace(/^"|"$/g, "").replace(/^\/[^/]*\/[^/]*\//, ""); // drop "/mozilla.org/20050126_1/" prefixes
  if (!z) return "UTC";
  if (WINDOWS_TZ[z]) return WINDOWS_TZ[z];
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return z; } catch { return "UTC"; }
}

const fmts = new Map();
function parts(ms, tz) {
  let f = fmts.get(tz);
  if (!f) fmts.set(tz, f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" }));
  const o = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday) };
}

// minutes east of UTC that the zone has at this instant
export function offsetAt(ms, tz) {
  if (tz === "UTC") return 0;
  const p = parts(ms, tz);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000) / 6e4);
}

// wall-clock time in a zone → UTC ms (DST gaps move forward, overlaps take the first)
export function wallToUtc(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  if (tz === "UTC") return guess;
  let t = guess - offsetAt(guess, tz) * 6e4;
  const o2 = offsetAt(t, tz);
  if (guess - o2 * 6e4 !== t) t = guess - o2 * 6e4;
  return t;
}

// the wall clock of a UTC instant in a zone
export function utcToWall(ms, tz) { return parts(ms, tz); }

function unfold(text) {
  return String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function prop(line) {
  // NAME;PARAM=a;PARAM2="b:c":value
  let i = 0, q = false;
  for (; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ":" && !q) break; }
  const head = line.slice(0, i), value = line.slice(i + 1);
  const bits = head.split(";");
  const params = {};
  for (const b of bits.slice(1)) { const k = b.indexOf("="); if (k > 0) params[b.slice(0, k).toUpperCase()] = b.slice(k + 1).replace(/^"|"$/g, ""); }
  return { name: bits[0].toUpperCase(), params, value };
}

const unescapeText = (v) => String(v || "").replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

// a DATE or DATE-TIME value → {ms, allDay, wall:{y,mo,d,h,mi,s}, tz}
export function parseTime(value, params = {}, fallbackTz = "UTC") {
  const v = String(value || "").trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (!m[4] || params.VALUE === "DATE") return { ms: Date.UTC(y, mo - 1, d), allDay: true, wall: { y, mo, d, h: 0, mi: 0, s: 0 }, tz: "UTC" };
  const [h, mi, s] = [+m[4], +m[5], +(m[6] || 0)];
  const tz = m[7] ? "UTC" : zoneName(params.TZID || fallbackTz);
  return { ms: wallToUtc(y, mo, d, h, mi, s, tz), allDay: false, wall: { y, mo, d, h, mi, s }, tz };
}

function parseDuration(v) {
  const m = String(v || "").match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const ms = (+(m[2] || 0) * 7 * DAY) + (+(m[3] || 0) * DAY) + (+(m[4] || 0) * 36e5) + (+(m[5] || 0) * 6e4) + (+(m[6] || 0) * 1e3);
  return m[1] === "-" ? -ms : ms;
}

function parseRule(v) {
  const r = {};
  for (const kv of String(v || "").split(";")) { const [k, x] = kv.split("="); if (k && x != null) r[k.toUpperCase()] = x; }
  return r;
}

const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// the wall dates (y, mo, d) a rule produces, in order, starting at the first occurrence
function* ruleDates(rule, w0) {
  const freq = rule.FREQ, n = Math.max(1, +rule.INTERVAL || 1);
  const byday = (rule.BYDAY || "").split(",").filter(Boolean).map((x) => { const m = x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/); return m ? { nth: m[1] ? +m[1] : 0, wd: WD[m[2]] } : null; }).filter(Boolean);
  const bymd = (rule.BYMONTHDAY || "").split(",").filter(Boolean).map(Number);
  const base = Date.UTC(w0.y, w0.mo - 1, w0.d);
  const asWall = (t) => { const x = new Date(t); return { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate() }; };
  if (freq === "DAILY") { for (let i = 0; i < 4000; i++) yield asWall(base + i * n * DAY); return; }
  if (freq === "WEEKLY") {
    const days = byday.length ? byday.map((b) => b.wd).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : [new Date(base).getUTCDay()];
    const weekStart = base - ((new Date(base).getUTCDay() + 6) % 7) * DAY; // Monday of the first week
    for (let wk = 0; wk < 1000; wk++) {
      for (const wd of days) {
        const t = weekStart + wk * n * 7 * DAY + ((wd + 6) % 7) * DAY;
        if (t >= base) yield asWall(t);
      }
    }
    return;
  }
  if (freq === "MONTHLY" || freq === "YEARLY") {
    for (let k = 0; k < 600; k++) {
      const y = freq === "YEARLY" ? w0.y + k * n : w0.y + Math.floor((w0.mo - 1 + k * n) / 12);
      const mo = freq === "YEARLY" ? w0.mo : ((w0.mo - 1 + k * n) % 12) + 1;
      const len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      let days = [];
      if (bymd.length) days = bymd.map((d) => (d < 0 ? len + 1 + d : d));
      else if (byday.length) {
        for (const b of byday) {
          const all = [];
          for (let d = 1; d <= len; d++) if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() === b.wd) all.push(d);
          if (!b.nth) days.push(...all); else days.push(b.nth > 0 ? all[b.nth - 1] : all[all.length + b.nth]);
        }
      } else days = [w0.d];
      for (const d of [...new Set(days)].filter((d) => d >= 1 && d <= len).sort((a, b) => a - b)) {
        const t = Date.UTC(y, mo - 1, d);
        if (t >= base) yield { y, mo, d };
      }
    }
  }
}

// parse a calendar and expand it into instances overlapping [from, to)
export function parseIcs(text, { from = Date.now() - DAY, to = Date.now() + 21 * DAY } = {}) {
  const lines = unfold(text);
  const raw = [];
  let cur = null, depth = 0, calTz = "UTC";
  for (const line of lines) {
    if (!line) continue;
    const p = prop(line);
    if (p.name === "X-WR-TIMEZONE") calTz = zoneName(p.value);
    if (p.name === "BEGIN") { if (p.value.toUpperCase() === "VEVENT" && !cur) { cur = { props: [] }; depth = 0; } else if (cur) depth++; continue; }
    if (p.name === "END") { if (cur && depth) depth--; else if (cur && p.value.toUpperCase() === "VEVENT") { raw.push(cur); cur = null; } continue; }
    if (cur && !depth) cur.props.push(p);
  }
  const events = [];
  const overrides = new Map(); // uid → Set of RECURRENCE-ID ms
  const parsed = raw.map((ev) => {
    const get = (n) => ev.props.find((p) => p.name === n);
    const all = (n) => ev.props.filter((p) => p.name === n);
    const st = get("DTSTART") && parseTime(get("DTSTART").value, get("DTSTART").params, calTz);
    if (!st) return null;
    const en = get("DTEND") && parseTime(get("DTEND").value, get("DTEND").params, calTz);
    const dur = en ? en.ms - st.ms : get("DURATION") ? parseDuration(get("DURATION").value) : (st.allDay ? DAY : 0);
    const desc = unescapeText(get("DESCRIPTION")?.value);
    const url = get("URL")?.value || (desc.match(/https?:\/\/(?:lu\.ma|luma\.com)\/[A-Za-z0-9_-]+/) || [])[0] || "";
    const rid = get("RECURRENCE-ID") && parseTime(get("RECURRENCE-ID").value, get("RECURRENCE-ID").params, calTz);
    const ex = new Set();
    for (const p of all("EXDATE")) for (const v of p.value.split(",")) { const t = parseTime(v, p.params, calTz); if (t) ex.add(t.ms); }
    const o = {
      uid: get("UID")?.value || "", title: unescapeText(get("SUMMARY")?.value), loc: unescapeText(get("LOCATION")?.value), url,
      desc: desc.slice(0, 2000), st, dur: Math.max(0, dur), allDay: st.allDay,
      busy: (get("TRANSP")?.value || "").toUpperCase() !== "TRANSPARENT" && (get("STATUS")?.value || "").toUpperCase() !== "CANCELLED",
      cancelled: (get("STATUS")?.value || "").toUpperCase() === "CANCELLED",
      rule: get("RRULE") ? parseRule(get("RRULE").value) : null, ex, rid: rid ? rid.ms : null,
    };
    if (o.rid != null) { if (!overrides.has(o.uid)) overrides.set(o.uid, new Set()); overrides.get(o.uid).add(o.rid); }
    return o;
  }).filter(Boolean);

  const push = (o, start) => {
    const end = start + o.dur;
    if (o.cancelled || end <= from || start >= to) return;
    events.push({ uid: o.uid, title: o.title, start, end, allDay: o.allDay, loc: o.loc, url: o.url, busy: o.busy, desc: o.desc });
  };
  for (const o of parsed) {
    if (!o.rule || o.rid != null) { push(o, o.st.ms); continue; }
    const until = o.rule.UNTIL ? parseTime(o.rule.UNTIL, {}, o.st.tz)?.ms ?? Infinity : Infinity;
    const count = o.rule.COUNT ? +o.rule.COUNT : Infinity;
    const skip = overrides.get(o.uid) || new Set();
    let k = 0;
    for (const w of ruleDates(o.rule, o.st.wall)) {
      const start = o.allDay ? Date.UTC(w.y, w.mo - 1, w.d) : wallToUtc(w.y, w.mo, w.d, o.st.wall.h, o.st.wall.mi, o.st.wall.s, o.st.tz);
      if (start > until || k >= count || start >= to) break;
      k++;
      if (o.ex.has(start) || skip.has(start)) continue;
      push(o, start);
    }
  }
  events.sort((a, b) => a.start - b.start);
  return { tz: calTz, events };
}

// ---- out ----

const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dstamp = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");

function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = "", n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

// events: [{uid, title, start, end, allDay?, loc?, url?, desc?}]
export function writeIcs({ name, events, now = Date.now(), method }) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//instagent//connect//EN", "CALSCALE:GREGORIAN"];
  if (method) L.push(`METHOD:${method}`);
  if (name) L.push(`X-WR-CALNAME:${esc(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT30M", "X-PUBLISHED-TTL:PT30M");
  for (const e of events) {
    L.push("BEGIN:VEVENT", `UID:${esc(e.uid)}`, `DTSTAMP:${stamp(now)}`);
    if (e.allDay) L.push(`DTSTART;VALUE=DATE:${dstamp(e.start)}`, `DTEND;VALUE=DATE:${dstamp(Math.max(e.end, e.start + DAY))}`);
    else L.push(`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`);
    L.push(`SUMMARY:${esc(e.title || "Busy")}`);
    if (e.loc) L.push(`LOCATION:${esc(e.loc)}`);
    if (e.url) L.push(`URL:${e.url}`);
    if (e.desc) L.push(`DESCRIPTION:${esc(e.desc)}`);
    if (e.busy === false) L.push("TRANSP:TRANSPARENT");
    if (e.organizer) L.push(`ORGANIZER:mailto:${e.organizer}`);
    for (const a of e.attendees || []) L.push(`ATTENDEE;RSVP=TRUE:mailto:${a}`);
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
