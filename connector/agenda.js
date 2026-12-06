// One agenda per person: every source's events merged, where they are when, and when they are free.
// Pure functions; the Vault keeps the inputs, the worker calls these.

import { wallToUtc, utcToWall } from "./ics.js";

const DAY = 864e5;

// common conference cities and their zones; places carry their own tz when they come from elsewhere
export const CITY_TZ = {
  atlanta: "America/New_York", "new york": "America/New_York", boston: "America/New_York", toronto: "America/Toronto", montreal: "America/Toronto",
  "san francisco": "America/Los_Angeles", "san diego": "America/Los_Angeles", "los angeles": "America/Los_Angeles", seattle: "America/Los_Angeles", "palo alto": "America/Los_Angeles", "mountain view": "America/Los_Angeles", vancouver: "America/Vancouver",
  chicago: "America/Chicago", austin: "America/Chicago", denver: "America/Denver",
  sydney: "Australia/Sydney", melbourne: "Australia/Melbourne", paris: "Europe/Paris", london: "Europe/London", berlin: "Europe/Berlin", zurich: "Europe/Zurich", amsterdam: "Europe/Amsterdam",
  beijing: "Asia/Shanghai", shanghai: "Asia/Shanghai", hangzhou: "Asia/Shanghai", shenzhen: "Asia/Shanghai", "hong kong": "Asia/Hong_Kong", taipei: "Asia/Taipei",
  singapore: "Asia/Singapore", tokyo: "Asia/Tokyo", seoul: "Asia/Seoul", bangalore: "Asia/Kolkata", "tel aviv": "Asia/Jerusalem",
  "北京": "Asia/Shanghai", "上海": "Asia/Shanghai", "杭州": "Asia/Shanghai", "深圳": "Asia/Shanghai", "香港": "Asia/Hong_Kong", "台北": "Asia/Taipei", "新加坡": "Asia/Singapore",
  "亚特兰大": "America/New_York", "悉尼": "Australia/Sydney", "巴黎": "Europe/Paris", "伦敦": "Europe/London", "旧金山": "America/Los_Angeles", "纽约": "America/New_York", "东京": "Asia/Tokyo",
};

export const cityKey = (c) => String(c || "").trim().toLowerCase().replace(/,.*$/, "").replace(/\s+/g, " ");
export const cityTz = (c) => CITY_TZ[cityKey(c)] || null;

// a city named in a location string ("Georgia World Congress Center, Atlanta, GA")
export function cityIn(loc) {
  const s = String(loc || "").toLowerCase();
  if (!s) return null;
  for (const c of Object.keys(CITY_TZ)) if (s.includes(c)) return c;
  return null;
}

// sources: {calendar:{events:[...]}, luma:{events:[...]}, ...}; each event {uid,title,start,end,allDay,loc,url,busy}
// own: meetings made through instagent (bookings). Returns {busy:[[s,e,src]], events:[{...,src}]}
export function merge(sources, { own = [], allDayBusy = false, from = -Infinity, to = Infinity } = {}) {
  const events = [];
  const seen = new Map(); // the same event in two sources (Luma also in Google): keep one, prefer the one with a url
  const key = (e) => (e.url ? e.url.replace(/^https?:\/\/(www\.)?(lu\.ma|luma\.com)\//, "luma/").replace(/[?#].*$/, "") : `${(e.title || "").trim().toLowerCase()}|${e.start}`);
  for (const [src, s] of Object.entries(sources || {})) {
    for (const e of (s && s.events) || []) {
      if (e.end <= from || e.start >= to) continue;
      const k = key(e);
      const prev = seen.get(k);
      if (prev) { if (!prev.url && e.url) Object.assign(prev, { url: e.url }); if (!prev.status && e.status) prev.status = e.status; prev.srcs.push(src); continue; }
      const x = { ...e, src, srcs: [src] };
      seen.set(k, x);
      events.push(x);
    }
  }
  for (const b of own) events.push({ ...b, src: "instagent", srcs: ["instagent"], busy: true });
  events.sort((a, b) => a.start - b.start);
  const busy = [];
  for (const e of events) {
    if (e.busy === false) continue;
    if (e.allDay && !allDayBusy) continue;
    if (e.status && /declined|waitlist|cancel/.test(e.status)) continue;
    busy.push([e.start, e.end, e.src]);
  }
  return { busy: union(busy), events };
}

// overlapping intervals merged (keeps the first src)
export function union(iv) {
  const a = iv.filter((x) => x[1] > x[0]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const x of a) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]);
    else out.push([x[0], x[1], x[2]]);
  }
  return out;
}

// places: what the person said ([{from,to,city,venue?,src:"said"}]) beats what we infer from events with a location
export function inferPlaces(events, said = []) {
  const out = said.map((p) => ({ ...p, src: "said", tz: p.tz || cityTz(p.city) }));
  const covered = (t) => out.some((p) => p.src === "said" && t >= p.from && t < p.to);
  for (const e of events) {
    const city = e.city || cityIn(e.loc);
    if (!city || covered(e.start)) continue;
    out.push({ from: e.start, to: e.end, city, venue: e.loc || "", src: "guess", why: e.title || "", tz: cityTz(city) });
  }
  return out.sort((a, b) => a.from - b.from);
}

// where they are at t: a said place covering t, else the nearest guess the same day, else null
export function placeAt(places, t) {
  const said = places.find((p) => p.src === "said" && t >= p.from && t < p.to);
  if (said) return said;
  const day = places.filter((p) => p.src !== "said" && Math.abs(p.from - t) < DAY / 2);
  return day.sort((a, b) => Math.abs(a.from - t) - Math.abs(b.from - t))[0] || null;
}

// free time = their bookable hours (rules, in the tz of where they are that day) − busy − holds
// rules: {days:[1..7 Mon=1], start:"09:00", end:"19:00", tz}
export const DEFAULT_RULES = { days: [1, 2, 3, 4, 5, 6, 7], start: "09:00", end: "20:00" };

export function freeSlots({ busy = [], holds = [], places = [], rules = DEFAULT_RULES, tz = "UTC", from, to, minutes = 30, now = Date.now() }) {
  const r = { ...DEFAULT_RULES, ...rules };
  const [sh, sm] = r.start.split(":").map(Number), [eh, em] = r.end.split(":").map(Number);
  const blocked = union([...busy, ...holds.map((h) => [h.start, h.end, "hold"])]);
  const out = [];
  for (let t = from - DAY; t < to + DAY; t += DAY) {
    const where = placeAt(places, t + DAY / 2);
    const z = (where && where.tz) || r.tz || tz;
    const w = utcToWall(t + DAY / 2, z);
    const dow = w.wd === 0 ? 7 : w.wd;
    if (!r.days.includes(dow)) continue;
    let s = Math.max(wallToUtc(w.y, w.mo, w.d, sh, sm, 0, z), from, now);
    const e = Math.min(wallToUtc(w.y, w.mo, w.d, eh, em, 0, z), to);
    if (e <= s) continue;
    for (const b of blocked) {
      if (b[1] <= s || b[0] >= e) continue;
      if (b[0] > s) out.push([s, b[0], z, where ? where.city : null]);
      s = Math.max(s, b[1]);
    }
    if (e > s) out.push([s, e, z, where ? where.city : null]);
  }
  // dedupe days that came out twice from the ±1 day sweep, keep only gaps long enough
  const seen = new Set();
  return out.filter((x) => x[1] - x[0] >= minutes * 6e4).filter((x) => { const k = `${x[0]}|${x[1]}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a[0] - b[0]);
}

// two people's free time → up to n start times, spread over different days, rounded to the half hour
// each side: {free:[[s,e,tz,city]]}; same city at that time → in person, else online
export function propose(a, b, { minutes = 30, n = 3 } = {}) {
  const out = [];
  const step = 30 * 6e4;
  for (const x of a.free) for (const y of b.free) {
    const s = Math.ceil(Math.max(x[0], y[0]) / step) * step, e = Math.min(x[1], y[1]);
    if (e - s < minutes * 6e4) continue;
    const same = x[3] && y[3] && cityKey(x[3]) === cityKey(y[3]);
    out.push({ start: s, end: s + minutes * 6e4, tz: x[2], tzOther: y[2], city: same ? x[3] : null, mode: same ? "in_person" : "online" });
  }
  out.sort((p, q) => p.start - q.start);
  const picked = [], days = new Set();
  for (const p of out) { const d = Math.floor(p.start / DAY); if (days.has(d)) continue; days.add(d); picked.push(p); if (picked.length >= n) break; }
  for (const p of out) { if (picked.length >= n) break; if (!picked.includes(p) && picked.every((q) => Math.abs(q.start - p.start) >= 2 * 36e5)) picked.push(p); }
  return picked.sort((p, q) => p.start - q.start);
}

// what the owner sees about their own agenda in one block of text (for the harness)
export function describe({ events, places, free, tz, from, to, max = 12 }) {
  const f = (ms, z) => { const w = utcToWall(ms, z); return `${w.mo}/${w.d} ${String(w.h).padStart(2, "0")}:${String(w.mi).padStart(2, "0")}`; };
  const lines = [];
  for (const e of events.filter((e) => e.end > from && e.start < to).slice(0, max)) {
    const z = (placeAt(places, e.start) || {}).tz || tz;
    lines.push(`${e.allDay ? `${f(e.start, "UTC").split(" ")[0]} (all day)` : `${f(e.start, z)}–${f(e.end, z).split(" ")[1]} ${z}`} ${e.title || "busy"}${e.status ? ` [${e.status}]` : ""}${e.loc ? ` @ ${e.loc}` : ""}${e.url ? ` ${e.url}` : ""} (${e.srcs ? e.srcs.join("+") : e.src})`);
  }
  const pl = places.filter((p) => p.to > from && p.from < to).map((p) => `${f(p.from, p.tz || tz).split(" ")[0]}–${f(p.to, p.tz || tz).split(" ")[0]} ${p.city}${p.venue ? ` (${p.venue})` : ""}${p.src === "guess" ? " [guessed, ask before relying on it]" : ""}`);
  const fr = free.slice(0, 8).map((x) => `${f(x[0], x[2])}–${f(x[1], x[2]).split(" ")[1]} ${x[2]}`);
  return { events: lines, places: pl, free: fr };
}
