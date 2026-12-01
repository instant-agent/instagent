import test from 'node:test';
import assert from 'node:assert/strict';
import { wxkfCont, wxkfLeft, wxkfOpenWindow, wxkfSendMsg, wxkfTease, wxkfPending } from '../../relink-relay/live/instant/wxkf.js';
import { localWxkf } from './support/wxkf.mjs';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('a fresh Node process recovers persisted continuation after forced exit', t => {
  const directory = mkdtempSync(join(tmpdir(), 'wxkf-restart-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const storage = join(directory, 'store.json');
  const sent = join(directory, 'sent.json');
  const key = 'wxkf:pend:fixture-user';
  writeFileSync(storage, JSON.stringify({ 'wxkf:at': 'fixture-token', handles: '{}', [key]: ['first', 'second'].map(content => ({ msgtype: 'text', body: { content } })) }));
  writeFileSync(sent, '[]');
  const script = `
    import { readFileSync, writeFileSync } from 'node:fs';
    import { wxkfCont } from ${JSON.stringify(new URL('../../relink-relay/live/instant/wxkf.js', import.meta.url).href)};
    const storage = ${JSON.stringify(storage)}, sent = ${JSON.stringify(sent)}, key = ${JSON.stringify(key)};
    const load = () => JSON.parse(readFileSync(storage));
    const save = data => writeFileSync(storage, JSON.stringify(data));
    const env = { RL: {
      get: async (key, type) => { const value = load()[key]; return value == null ? null : type === 'json' ? value : typeof value === 'string' ? value : JSON.stringify(value); },
      put: async (k, value) => { const data = load(); try { data[k] = JSON.parse(value); } catch { data[k] = value; } save(data);
        if (process.env.FIXTURE_CRASH === 'yes' && k === key && data[k].length === 1) process.exit(77); },
      delete: async k => { const data = load(); delete data[k]; save(data); }
    }};
    globalThis.fetch = async (_, options) => { const body = JSON.parse(options.body); const calls = JSON.parse(readFileSync(sent)); calls.push(body.text.content); writeFileSync(sent, JSON.stringify(calls)); return Response.json({ msgid: 'fixture-receipt' }); };
    await wxkfCont(env, 'fixture-kf|fixture-user');
  `;
  const run = crash => spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, FIXTURE_CRASH: crash }, encoding: 'utf8' });
  const stopped = run('yes');
  assert.equal(stopped.status, 77, stopped.stderr);
  const restarted = run('no');
  assert.equal(restarted.status, 0, restarted.stderr);
  assert.deepEqual(JSON.parse(readFileSync(sent)), ['first', 'second']);
  assert.equal(Object.hasOwn(JSON.parse(readFileSync(storage)), key), false);
});

test('the fifth message invites continuation; tapping in a new window delivers stored messages once in order', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t);
  const at = Date.now() - 2000;
  data.set('wxkf:q:' + who, JSON.stringify({ n: 4, at }));
  await wxkfSendMsg(env, chat, 'text', { content: 'Hi @tester' });
  await wxkfSendMsg(env, chat, 'image', { media_id: 'fixture-picture' });
  assert.equal(calls.length, 1);
  const invitation = calls[0].body;
  assert.equal(invitation.touser, who);
  assert.equal(invitation.open_kfid, 'fixture-kf');
  assert.equal(invitation.msgtype, 'msgmenu');
  assert.deepEqual(invitation.msgmenu.list[0].click, { id: 'm|cont', content: 'Stay online' });
  assert.match(invitation.msgmenu.head_content, /WeChat limits/);
  assert.equal(await wxkfLeft(env, chat), 0);
  await wxkfOpenWindow(env, who, (at + 1000) / 1000);
  assert.equal(await wxkfCont(env, chat), true);
  assert.deepEqual(calls.slice(1).map(({ body }) => [body.msgtype, body[body.msgtype]]), [
    ['text', { content: 'Hi @display-name' }], ['image', { media_id: 'fixture-picture' }],
  ]);
  assert.equal(await wxkfLeft(env, chat), 3);
  assert.equal(await wxkfCont(env, chat), false);
  assert.equal(data.has('wxkf:pend:' + who), false);
  assert.equal(calls.length, 3);
});

test('a rejected continuation keeps the failed suffix and retries without repeating accepted messages', async (t) => {
  let reject = true;
  const { env, data, calls, chat, who } = await localWxkf(t, ({ body }) =>
    reject && body.text?.content === 'second' ? { errcode: 45009, errmsg: 'fixture rejection' } : {});
  const key = 'wxkf:pend:' + who;
  data.set(key, JSON.stringify(['first', 'second', 'third'].map(content => ({ msgtype: 'text', body: { content }, at: Date.now() }))));
  data.set('wxkf:q:' + who, JSON.stringify({ n: 0, at: Date.now() }));
  assert.equal(await wxkfCont(env, chat), true);
  assert.deepEqual(JSON.parse(data.get(key)).map(x => x.body.content), ['second', 'third']);
  assert.deepEqual(calls.map(x => x.body.text.content), ['first', 'second']);
  reject = false;
  assert.equal(await wxkfCont(env, chat), true);
  assert.deepEqual(calls.map(x => x.body.text.content), ['first', 'second', 'second', 'third']);
  assert.equal(data.has(key), false);
});

test('an unknown send result retains recovery data without automatically retrying', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t, () => { throw new Error('fixture connection lost'); });
  const key = 'wxkf:pend:' + who;
  const pending = [{ msgtype: 'text', body: { content: 'uncertain' }, at: Date.now() }];
  data.set(key, JSON.stringify(pending));
  await wxkfCont(env, chat);
  const recovery = JSON.parse(data.get(key));
  assert.equal(recovery[0].body.content, 'uncertain');
  assert.equal(recovery[0].deliveryState, 'sending');
  assert.equal(await wxkfCont(env, chat), true);
  assert.equal(calls.length, 1);
});

test('a rejection preserves messages queued during the failed send', async (t) => {
  let fixture;
  fixture = await localWxkf(t, async () => {
    const key = 'wxkf:pend:' + fixture.who;
    const queued = JSON.parse(fixture.data.get(key));
    queued.push({ msgtype: 'text', body: { content: 'new' } });
    fixture.data.set(key, JSON.stringify(queued));
    return { errcode: 45009, errmsg: 'fixture rejection' };
  });
  const { env, data, chat, who } = fixture;
  const key = 'wxkf:pend:' + who;
  data.set(key, JSON.stringify([{ msgtype: 'text', body: { content: 'old' } }]));
  await wxkfCont(env, chat);
  assert.deepEqual(JSON.parse(data.get(key)).map(x => x.body.content), ['old', 'new']);
});

test('restart resumes unsent suffix after a durable successful acknowledgement', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t);
  const key = 'wxkf:pend:' + who;
  data.set(key, JSON.stringify(['first', 'second'].map(content => ({ msgtype: 'text', body: { content } }))));
  const put = env.RL.put;
  let crashed = false;
  env.RL.put = async (k, value, options) => {
    await put(k, value, options);
    if (k === key && !crashed && JSON.parse(value).length === 1) {
      crashed = true;
      throw new Error('fixture process exited after checkpoint');
    }
  };
  await assert.rejects(wxkfCont(env, chat), /process exited/);
  // New adapter instance, same persisted store; no in-memory continuation state.
  const restarted = { ...env, RL: { ...env.RL, put } };
  await wxkfCont(restarted, chat);
  assert.deepEqual(calls.map(x => x.body.text.content), ['first', 'second']);
  assert.equal(data.has(key), false);
});

test('restart retains an interrupted send and unsent suffix without duplicate notification', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t);
  const key = 'wxkf:pend:' + who;
  data.set(key, JSON.stringify(['first', 'second'].map(content => ({ msgtype: 'text', body: { content } }))));
  const put = env.RL.put;
  env.RL.put = async (k, value, options) => {
    await put(k, value, options);
    if (k === key && JSON.parse(value)[0]?.deliveryState === 'sending') throw new Error('fixture process exited before receipt');
  };
  await assert.rejects(wxkfCont(env, chat), /process exited/);
  await wxkfCont({ ...env, RL: { ...env.RL, put } }, chat);
  assert.deepEqual(calls.map(x => x.body.text.content), ['second']);
  assert.deepEqual(JSON.parse(data.get(key)).map(x => x.body.content), ['first']);
  assert.equal(JSON.parse(data.get(key))[0].deliveryState, 'sending');
});

test('unknown result does not block later messages or extend three-day retention', async t => {
  let unknown = true;
  const { env, data, calls, writes, chat, who } = await localWxkf(t, ({ body }) => {
    if (body.text.content === 'unknown' && unknown) throw new Error('fixture missing receipt');
    return {};
  });
  const key = 'wxkf:pend:' + who;
  data.set(key, JSON.stringify(['unknown', 'later'].map(content => ({ msgtype: 'text', body: { content } }))));
  await wxkfCont(env, chat);
  assert.deepEqual(calls.map(x => x.body.text.content), ['unknown', 'later']);
  assert.equal(JSON.parse(data.get(key)).length, 1);
  const record = JSON.parse(data.get(key))[0];
  assert.equal(writes.filter(x => x.key === key).at(-1).options.expiration, Math.ceil((record.at + 3 * 864e5) / 1000));
  unknown = false;
  await wxkfCont({ ...env, RL: { ...env.RL } }, chat);
  assert.deepEqual(calls.map(x => x.body.text.content), ['unknown', 'later']);
  assert.equal(JSON.parse(data.get(key)).length, 1);
});

test('sending becomes abnormal only after ten minutes and expires after three days', async t => {
  const { env, data, calls, chat, who } = await localWxkf(t);
  const key = 'wxkf:pend:' + who;
  const at = Date.now() - 11 * 60e3;
  const item = { id: 'fixture-id', at, sendingAt: at, msgtype: 'text', body: { content: 'uncertain' }, deliveryState: 'sending' };
  assert.equal(wxkfPending([item], at + 10 * 60e3)[0].deliveryState, 'sending');
  assert.equal(wxkfPending([item], at + 10 * 60e3 + 1)[0].deliveryState, 'abnormal');
  assert.equal(wxkfPending([item], at + 3 * 864e5).length, 0);
  data.set(key, JSON.stringify([item, { msgtype: 'text', body: { content: 'later' }, at: Date.now() }]));
  await wxkfCont(env, chat);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.text.content, 'later');
  assert.equal(JSON.parse(data.get(key))[0].deliveryState, 'abnormal');
  data.set(key, JSON.stringify([{ ...item, at: Date.now() - 3 * 864e5 - 1 }]));
  assert.equal(await wxkfCont(env, chat), false);
  assert.equal(data.has(key), false);
});

test('newer queued messages do not extend an older unknown entry lifetime', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { env, data, calls, chat, who } = await localWxkf(t);
  const key = 'wxkf:pend:' + who;
  const at = now - 3 * 864e5 + 1000;
  data.set(key, JSON.stringify([{ id: 'old', at, sendingAt: at, deliveryState: 'sending', msgtype: 'text', body: { content: 'old' } }]));
  data.set('wxkf:q:' + who, JSON.stringify({ n: 5, at: now }));
  await wxkfSendMsg(env, chat, 'text', { content: 'new' });
  assert.equal(JSON.parse(data.get(key))[0].deliveryState, 'abnormal');
  assert.equal(JSON.parse(data.get(key))[0].at, at);
  now += 1001;
  await wxkfOpenWindow(env, who, now / 1000);
  await wxkfCont(env, chat);
  assert.deepEqual(calls.map(x => x.body.text.content), ['new']);
  assert.equal(data.has(key), false);
});

test('a long persisted queue keeps the remainder for the next window', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t);
  const key = 'wxkf:pend:' + who;
  data.set(key, JSON.stringify(['1', '2', '3', '4', '5', '6'].map(content => ({ msgtype: 'text', body: { content } }))));
  data.set('wxkf:q:' + who, JSON.stringify({ n: 0, at: Date.now() - 2000 }));
  await wxkfCont(env, chat);
  assert.deepEqual(JSON.parse(data.get(key)).map(x => x.body.content), ['5', '6']);
  assert.equal(calls.filter(x => x.body.msgtype === 'msgmenu').length, 1);
  await wxkfOpenWindow(env, who, Date.now() / 1000);
  await wxkfCont(env, chat);
  assert.deepEqual(calls.filter(x => x.body.msgtype === 'text').map(x => x.body.text.content), ['1', '2', '3', '4', '5', '6']);
  assert.equal(data.has(key), false);
});

test('the reminder takes just the last slot and has the Chinese continue action', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t);
  data.set('wxkf:q:' + who, JSON.stringify({ n: 3, at: Date.now() }));
  await wxkfTease(env, chat);
  assert.equal(calls.length, 0);
  data.set('wxkf:q:' + who, JSON.stringify({ n: 4, at: Date.now() }));
  await wxkfTease(env, chat);
  await wxkfTease(env, chat);
  assert.equal(calls.length, 1);
  const menu = calls[0].body.msgmenu;
  assert.match(menu.head_content, /有新消息在等你。微信客服能发的消息条数有限/);
  assert.deepEqual(menu.list[0].click, { id: 'm|cont', content: '继续在线' });
  assert.equal(await wxkfLeft(env, chat), 0);
});
