import assert from "node:assert/strict";
import test from "node:test";
import { HOUR, DAY } from "../ics.js";
import { MeetingStore } from "../meeting-store.js";

function storedMeetings(initial) {
  const rows = new Map([["meetings", initial]]);
  const store = new MeetingStore({
    get(key) { return structuredClone(rows.get(key)); },
    put(key, value) { rows.set(key, structuredClone(value)); }
  });
  return { rows, store };
}

test("each side holds its slot for its own deadline and a booked meeting replaces the hold", async () => {
  const { rows, store } = storedMeetings({});
  const at = Date.now(), start = at + DAY, end = start + HOUR, expires = at + 5 * HOUR;
  const held = { id: "m1", state: "held", at, start, end, expires, other: "peer", topic: "conference" };
  await store.put({ ...held, role: "asked" });
  assert.deepEqual(rows.get("holds"), [{ id: "m1", start, end, until: at + 2 * HOUR }]);
  await store.put({ id: "m1", role: "asking" });
  assert.equal(rows.get("holds")[0].until, expires);
  await store.put({ id: "m1", state: "booked" });
  assert.deepEqual(rows.get("holds"), []);
  assert.deepEqual(rows.get("bookings"), [{ uid: "meet-m1", title: "Meeting with @peer: conference", start, end, status: "going" }]);
});

test("reading a legacy record expires pending requests and removes meetings past retention", async () => {
  const now = Date.now();
  const { rows, store } = storedMeetings({
    pending: { id: "pending", state: "held", expires: now - HOUR, end: now + DAY },
    old: { id: "old", state: "cancelled", changed: now - 9 * DAY, end: now - 8 * DAY }
  });
  const current = await store.all();
  assert.equal(current.pending.state, "expired");
  assert.deepEqual(Object.keys(current), ["pending"]);
  assert.deepEqual(rows.get("meetings"), current);
  assert.deepEqual(rows.get("holds"), []);
  assert.deepEqual(rows.get("bookings"), []);
});
