import test from 'node:test';
import assert from 'node:assert/strict';
import { aliveOf, waitingOf, reachNowOf } from '../../relink-relay/live/network/presence.js';

test('completed presence reads release their deadlines on success and failure', async (t) => {
  const active = new Set();
  const nativeSet = globalThis.setTimeout, nativeClear = globalThis.clearTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => {
    const id = nativeSet(fn, ms, ...args);
    if (ms === 5000) active.add(id);
    return id;
  });
  t.mock.method(globalThis, 'clearTimeout', (id) => { active.delete(id); nativeClear(id); });
  t.after(() => { for (const id of active) nativeClear(id); });
  const handles = Array.from({ length: 96 }, (_, i) => 'member-' + i);
  const read = async (h) => {
    if (h === 'member-0') throw new Error('offline');
    return 2;
  };
  for (const [lookup, name, fallback, ok] of [
    [aliveOf, 'lastSaid', 0, 2], [waitingOf, 'waitingOn', 0, 2], [reachNowOf, 'canGet', false, true],
  ]) {
    const values = await lookup({ [name]: read }, handles);
    assert.equal(values.size, handles.length);
    assert.equal(values.get(handles[0]), fallback);
    assert.equal(values.get(handles[1]), ok);
  }
  assert.equal(active.size, 0, 'pending five-second timers after 288 settled reads: ' + active.size);
});
