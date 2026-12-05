import { DAY, HOUR } from "./ics.js";

// Each participant's Vault holds its own copy. Calendar readers use the same
// holds and bookings keys regardless of which Worker version made the meeting.
function calendarEntries(meetings) {
  const holds = [];
  const bookings = [];
  for (const m of Object.values(meetings)) {
    if (m.state === "held") {
      const until = m.role === "asked" ? Math.min(m.at + 2 * HOUR, m.expires) : m.expires;
      holds.push({ id: m.id, start: m.start, end: m.end, until });
    } else if (m.state === "booked") {
      bookings.push({
        uid: `meet-${m.id}`, title: `Meeting with @${m.other}${m.topic ? `: ${m.topic}` : ""}`,
        start: m.start, end: m.end, status: "going"
      });
    }
  }
  return { holds, bookings };
}

function expireMeetings(meetings, now) {
  let changed = false;
  for (const [id, m] of Object.entries(meetings)) {
    if (m.state === "held" && m.expires < now) {
      m.state = "expired";
      m.changed = now;
      changed = true;
    }
    if (Math.max(m.end || 0, m.changed || 0) < now - 7 * DAY) {
      delete meetings[id];
      changed = true;
    }
  }
  return changed;
}

export class MeetingStore {
  constructor(storage) { this.storage = storage; }

  async all() {
    const meetings = await this.storage.get("meetings") || {};
    if (expireMeetings(meetings, Date.now())) {
      await this.storage.put("meetings", meetings);
      await this.syncCalendar(meetings);
    }
    return meetings;
  }

  async put(meeting) {
    const meetings = await this.all();
    const next = { ...meetings[meeting.id], ...meeting, changed: Date.now() };
    meetings[meeting.id] = next;
    await this.storage.put("meetings", meetings);
    await this.syncCalendar(meetings);
    return next;
  }

  // Preserve the historical RPC that rebuilds only the two calendar views.
  async syncCalendar(meetings) {
    const { holds, bookings } = calendarEntries(meetings);
    await this.storage.put("holds", holds);
    await this.storage.put("bookings", bookings);
  }
}
