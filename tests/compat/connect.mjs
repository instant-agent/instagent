import assert from 'node:assert/strict';

export function connectScenario() {
  const alice = 'fixture-alice', bob = 'fixture-bob';
  const day = 86400000;
  const meetingStart = Date.now() + 4 * day, eventStart = Date.now() + day;
  const calendarUrl = 'https://calendar-fixture.test/synthetic.ics';
  let meetingId, code, newCode, fullFeed, busyFeed, newBusyFeed;

  async function meeting(call, state) {
    for (const [owner, role] of [[alice, 'asking'], [bob, 'asked']]) {
      const rows = await call('meetings', owner);
      assert.equal(rows.length, 1);
      const m = rows[0];
      assert.deepEqual([m.id, m.start, m.end, m.topic, m.role, m.state], [
        meetingId, meetingStart, meetingStart + 30 * 60000, 'Fixture meeting', role, state,
      ]);
    }
  }

  async function checkBusy(http, url) {
    const body = await http(url);
    assert.match(body, /SUMMARY:Busy/);
    assert.doesNotMatch(body, /SUMMARY:Fixture/);
  }

  return {
    calendarUrl,
    calendarResponse(stage) {
      const stamp = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const lines = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:fixture-event',
        'SUMMARY:Fixture ' + stage, 'DTSTART:' + stamp(eventStart), 'DTEND:' + stamp(eventStart + 3600000),
        'END:VEVENT', 'END:VCALENDAR', '',
      ];
      return new Response(lines.join('\r\n'), { headers: { 'content-type': 'text/calendar' } });
    },
    async baseline(call, http) {
      code = (await call('link', alice, 'ics', 'en')).url;
      await http(code);
      await http(code, 200, { method: 'POST', body: new URLSearchParams({ k: 'ics', url: calendarUrl }) });
      await call('refresh', alice);
      assert.equal((await call('status', alice, 'alias-alice')).connections[0].status, 'ok');
      await call('status', bob, 'alias-bob');
      fullFeed = (await call('feed', alice, 'self')).url;
      busyFeed = (await call('feed', alice, 'friend')).url;
      assert.match(await http(fullFeed), /SUMMARY:Fixture baseline/);
      await checkBusy(http, busyFeed);
      const hold = await call('hold', alice, 'alias-alice', 'alias-bob', {
        start: meetingStart, minutes: 30, topic: 'Fixture meeting',
      });
      assert.ok(hold.id);
      meetingId = hold.id;
      await meeting(call, 'held');
    },
    async upgrade(call, http) {
      await http(code);
      assert.match(await http(fullFeed), /SUMMARY:Fixture baseline/);
      await call('refresh', alice);
      assert.match(await http(fullFeed), /SUMMARY:Fixture upgrade/);
      await meeting(call, 'held');
      assert.equal((await call('answer', bob, meetingId, true)).state, 'booked');
      await meeting(call, 'booked');
      await call('unshare', bob, 'friend');
      await checkBusy(http, busyFeed);
      await call('unshare', alice, 'friend');
      await http(busyFeed, 410);
      newBusyFeed = (await call('feed', alice, 'second-friend')).url;
      newCode = (await call('link', bob, 'ics', 'en')).url;
    },
    async rollback(call, http) {
      await http(code);
      await http(newCode);
      await http(busyFeed, 410);
      assert.match(await http(fullFeed), /SUMMARY:Fixture upgrade/);
      await checkBusy(http, newBusyFeed);
      await meeting(call, 'booked');
      assert.equal((await call('cancel', alice, meetingId)).was, 'booked');
      await meeting(call, 'cancelled');
      await call('refresh', alice);
      assert.match(await http(fullFeed), /SUMMARY:Fixture rollback/);
    },
  };
}
