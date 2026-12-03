import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardPageSeal } from '../../relink-relay/live/instant/card-answer.js';
import { roomFp } from '../../relink-relay/live/event-room.js';

// Use the already lockfile-managed Workers toolchain, not a new test dependency.
// Install it with: npm ci --prefix bio/worker
const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { Miniflare } = requireWorkers('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const origin = 'https://lab.and.bot';
const proofId = 'a'.repeat(16);
const proofToken = 'b'.repeat(32);
const wxkfKey = Buffer.alloc(32, 7);

async function fixture(t, { bindings = {}, modelAnswer, joinClaim, roomViews = {} } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'andbot-identity-runtime-'));
  let runtime;
  const outgoing = [];
  const joinRequests = [];
  const wxkfPages = new Map();
  let wxkfMessages = [{
    msgid: 'runtime-wxkf-message', origin: 3, send_time: Math.floor(Date.now() / 1000),
    open_kfid: 'runtime-kf', external_userid: 'runtime-wx-user', msgtype: 'text',
    text: { content: '绑定已有 bot' },
  }];
  const start = async () => {
    runtime = new Miniflare({
      name: 'andbot-identity-runtime-tests',
      modules: true,
      modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
      modulesRoot: root,
      scriptPath: join(root, 'tests/identity/runtime-worker.mjs'),
      // The lockfile-managed local workerd supports dates through June 2026.
      // These tests exercise real RPC/SQLite behavior, not September flag parity.
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      durableObjects: {
        IDENTITY: { className: 'IdentityRegistry', useSQLite: true },
        CONTACT_REAL: { className: 'ContactThread', useSQLite: true },
        PERSON_REAL: { className: 'PersonAgent', useSQLite: true },
        CONTACT: { className: 'ContactThread', useSQLite: true },
      },
      durableObjectsPersist: directory,
      kvNamespaces: ['RL'],
      bindings: {
        JOIN_CLAIM_KEY: 'runtime-test-internal-only',
        FEISHU_VERIFY_TOKEN: 'runtime-feishu-verification',
        FEISHU_APP_ID: 'runtime-feishu-app',
        FEISHU_APP_SECRET: 'runtime-feishu-secret',
        WEBHOOK_SECRET: 'runtime-loop-verification',
        LOOP_API_KEY: 'runtime-loop-token',
        LOOP_SENDER: 'runtime-loop-sender',
        BRIDGE_KEY: 'runtime-bridge-credential',
        WXKF_CORPID: 'runtime-corp',
        WXKF_TOKEN: 'runtime-wxkf-verification',
        WXKF_SECRET: 'runtime-wxkf-secret',
        WXKF_AESKEY: wxkfKey.toString('base64').replace(/=+$/, ''),
        OPS_KEY: 'runtime-operations-key',
        ...bindings,
      },
      outboundService: async (request) => {
        const url = new URL(request.url);
        const body = await request.text();
        outgoing.push({ url: url.href, body });
        if (modelAnswer && url.hostname === 'openrouter.ai') {
          return Response.json({ choices: [{ message: { content: modelAnswer(JSON.parse(body).messages) } }] });
        }
        if (url.hostname === 'api.dingtalk.com' && url.pathname === '/v1.0/oauth2/accessToken') {
          return Response.json({ accessToken: 'fixture-token', expireIn: 7200 });
        }
        if (url.hostname === 'api.dingtalk.com' && url.pathname === '/v1.0/robot/oToMessages/batchSend') {
          return Response.json({});
        }
        if (url.hostname === 'open.feishu.cn' && url.pathname.endsWith('/tenant_access_token/internal')) {
          return Response.json({ code: 0, tenant_access_token: 'runtime-feishu-token', expire: 3600 });
        }
        if (url.hostname === 'open.feishu.cn' && url.pathname.startsWith('/open-apis/im/v1/messages')) {
          return Response.json({ code: 0, data: { message_id: 'runtime-feishu-message' } });
        }
        if (url.hostname === 'open.feishu.cn' && url.pathname.startsWith('/open-apis/docx/v1/documents/')) {
          return Response.json({ code: 0, data: url.pathname.endsWith('/raw_content')
            ? { content: 'Runtime personal material. '.repeat(20) }
            : { document: { title: 'Runtime personal profile' } } });
        }
        if (url.hostname === 'a.loopmessage.com') return Response.json({ message_id: 'runtime-loop-message' });
        if (url.hostname === 'qyapi.weixin.qq.com' && url.pathname === '/cgi-bin/gettoken') {
          return Response.json({ errcode: 0, access_token: 'runtime-wxkf-access-token', expires_in: 3600 });
        }
        if (url.hostname === 'qyapi.weixin.qq.com' && url.pathname === '/cgi-bin/kf/sync_msg') {
          const page = wxkfPages.get(JSON.parse(body).cursor);
          if (page) return Response.json(page);
          return Response.json({
            errcode: 0, has_more: 0, next_cursor: 'runtime-next-cursor',
            msg_list: wxkfMessages,
          });
        }
        if (url.hostname === 'qyapi.weixin.qq.com' && url.pathname === '/cgi-bin/kf/send_msg') {
          return Response.json({ errcode: 0, errmsg: 'ok', msgid: 'runtime-wxkf-outgoing' });
        }
        throw new Error(`Unexpected external request to ${url.hostname}`);
      },
      serviceBindings: {
        JOIN: async (request) => {
          const path = new URL(request.url).pathname;
          assert.equal(request.headers.get('x-claim-key'), 'runtime-test-internal-only');
          if (path === '/join/api/im/draft' && request.method === 'GET') return Response.json({});
          if (path === '/join/api/im/roomview' && request.method === 'GET') {
            return Response.json(roomViews[new URL(request.url).searchParams.get('contact')] || {});
          }
          const body = await request.json();
          joinRequests.push({ path, body });
          if (path === '/join/api/im/text') return Response.json({ ok: true, draft: 'runtime-draft', fresh: true });
          if (path === '/join/api/im/say') return Response.json({ ok: true, aims: [] });
          if (path === '/join/api/im/review') return Response.json({ url: 'https://lab.and.bot/join/review' });
          if (path === '/join/api/claim' && joinClaim) return joinClaim(body);
          assert.equal(path, '/join/api/identity-proof');
          if (body.draftId !== proofId || body.token !== proofToken) {
            return Response.json({ ok: false, error: 'invalid_proof' }, { status: 403 });
          }
          return Response.json({ ok: true, handle: 'web-owner', contact: '+8613800000001', proofId });
        },
      },
    });
    await runtime.ready;
  };
  t.after(async () => {
    await runtime?.dispose();
    await rm(directory, { recursive: true, force: true });
  });
  await start();
  return {
    outgoing,
    joinRequests,
    setWxkfMessages(messages) { wxkfMessages = messages; },
    setWxkfPage(cursor, page) { wxkfPages.set(cursor, page); },
    async putKV(key, value) {
      const kv = await runtime.getKVNamespace('RL');
      await kv.put(key, value);
    },
    async getKV(key) {
      const kv = await runtime.getKVNamespace('RL');
      return kv.get(key);
    },
    async deleteKV(key) {
      const kv = await runtime.getKVNamespace('RL');
      await kv.delete(key);
    },
    async rpc(op, input = {}) {
      const response = await runtime.dispatchFetch(`${origin}/__test/rpc`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op, input }),
      });
      assert.equal(response.status, 200, 'test RPC handler should complete normally');
      return response.json();
    },
    async thread(name, op, ...args) {
      const res = await this.http('/__test/thread', { method: 'POST', body: { name, op, args } });
      assert.equal(res.status, 200, op);
      return (await res.json()).result;
    },
    async person(handle, op, ...args) {
      const response = await this.http('/__test/person', { method: 'POST', body: { handle, op, args } });
      assert.equal(response.status, 200, op);
      return (await response.json()).result;
    },
    async http(path, { method = 'GET', cookie, body, raw = false, base = origin, headers = {} } = {}) {
      return runtime.dispatchFetch(`${base}${path}`, {
        method,
        headers: {
          ...(method !== 'GET' ? {
            origin: base, 'content-type': 'application/json', 'x-andbot-request': '1',
          } : {}),
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }),
      });
    },
    async restart() {
      await runtime.dispose();
      await start();
    },
  };
}

test('standalone browser and verified IM binding commands choose the reader language before delivery', async t => {
  const f = await fixture(t, { bindings: { INTERCONTEXT_NETWORK: 'off', SELF_ORIGIN: 'http://localhost:8884' } });
  const web = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = web.headers.get('set-cookie').split(';', 1)[0];
  const { principal: { contact } } = await web.json();
  const send = (text, lang, stream = false) => f.http('/__test/relay/chat', { method: 'POST', cookie,
    headers: { 'x-test-real-contact': '1' }, body: { text, lang, stream } });
  const streaming = await send('/bind', 'en', true);
  assert.match(streaming.headers.get('content-type'), /ndjson/);
  const frames = (await streaming.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(frames, [{ type: 'ack' }, { type: 'reply', reply: 'Open the /bind/ page to confirm the binding.', to: 'identity', parts: 0 }]);
  assert.match((await (await send('/bind', 'zh-Hant')).json()).reply, /^请打开/);
  assert.match((await (await send('binding status', 'zh-Hans')).json()).reply, /^Open the \/bind/);
  await f.thread(contact + '|enam', 'setLang', 'en');
  const direct = await f.thread(contact + '|enam', 'inbound', contact, '/bind', null);
  assert.match(direct.reply, /^Bind from.*http:\/\/localhost:8884\/bind\//);

  const number = '+12025550170';
  async function im(text) {
    const start = f.outgoing.length;
    const result = await f.http('/__test/relay/loop', {
      method: 'POST',
      headers: { 'x-bridge-secret': 'runtime-loop-verification', 'x-test-real-contact': '1' },
      body: { event: 'message_inbound', webhook_id: crypto.randomUUID(), contact: number, channel: 'whatsapp', text },
    });
    assert.equal(result.status, 200);
    const sent = f.outgoing.slice(start).filter(({ url }) => new URL(url).hostname === 'a.loopmessage.com').map(({ body }) => JSON.parse(body));
    assert.equal(sent.length, 1);
    return sent[0].text;
  }
  assert.match(await im('binding status'), /^This chat is not bound/);
  const channel = await f.getKV('loop:whatsapp:' + number);
  await f.thread(channel + '|enam', 'setLang', 'zh-Hans');
  assert.match(await im('/bind'), /^绑定码：/);
  await f.thread(channel + '|enam', 'setLang', 'en');
  assert.match(await im('/bind'), /^Binding code:/);
  await owner(f, 'link-lang', 'binding-fixture');
  const offered = await f.rpc('offer', { handle: 'binding-fixture' });
  assert.equal(offered.ok, true);
  assert.equal(await im(offered.code), 'Connected this chat to your @binding-fixture.');
});

test('standalone share receipt uses the recipient locale and keeps quoted words intact', async t => {
  const f = await fixture(t, { bindings: { INTERCONTEXT_NETWORK: 'off', AGENT_INBOX: 'on' } });
  const account = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = account.headers.get('set-cookie').split(';', 1)[0];
  const { principal } = await account.json();
  const ownerHandle = 'receipt-owner', readerHandle = 'receipt-reader';
  assert.equal((await f.rpc('importOwner', { identity: principal, handle: ownerHandle })).ok, true);
  const reader = await owner(f, 'receiptr', readerHandle);
  await f.putKV('ownerc:' + readerHandle, reader.contact);
  await f.putKV('agentkeyof:' + readerHandle, 'fixture');
  await f.thread(principal.contact + '|enam', 'setLang', 'zh-Hans');
  await f.thread(reader.contact + '|enam', 'setLang', 'en');
  const seeded = await f.http('/__test/person-fixture', { method: 'POST', body: {
    handle: ownerHandle,
    snapshot: { kv: { profile: { handle: ownerHandle, name: 'Fixture', sourceIndex: [{ id: 'S1', label: 'Sample note' }] } }, chunks: [] },
  } });
  assert.equal(seeded.status, 200);
  async function approve(question) {
    const [request] = await f.person(ownerHandle, 'shareAsk', readerHandle, 'Recipient', question, ['label:Sample note']);
    const response = await f.http('/__test/relay/self', { method: 'POST', cookie, headers: {
      'x-test-real-contact': '1', 'x-test-real-person': '1',
    }, body: { share_answer: { id: request.id, yes: true } } });
    assert.equal(response.status, 200);
    return JSON.parse(await f.getKV('agentbox:' + readerHandle)).at(-1).text;
  }
  assert.equal(await approve('示例问题'), 'Fixture said yes to sharing what you asked about ("示例问题"). Ask again to get it.');
  await f.thread(principal.contact + '|enam', 'setLang', 'en');
  await f.thread(reader.contact + '|enam', 'setLang', 'zh-Hans');
  assert.equal(await approve('Example question'), 'Fixture 同意把你问到的资料给你（你问的是：Example question）。再问一次就能看到。');
  assert.deepEqual(f.outgoing, []);
});

test('a standalone handoff that carries no conversation reports only the current chat binding', async t => {
  const f = await fixture(t, { bindings: { INTERCONTEXT_NETWORK: 'off' } });
  const bound = await owner(f, 'handoff1', 'fixture-agent');
  const unbound = (await browser(f, 'handoff-unbound')).principal;
  async function handoff(contact, code) {
    await f.putKV('hand:' + code, JSON.stringify({ web: bound.contact, lang: 'en' }));
    const turn = await f.thread(contact + '|enam', 'inbound', contact, 'From the web ' + code, null);
    assert.equal(await f.getKV('hand:' + code), null, 'the handoff remains single-use');
    return turn;
  }
  const confirmed = await handoff(bound.contact, 'HABCDEFG');
  assert.equal(confirmed.layer, 'handoff-already');
  assert.equal(confirmed.reply, 'This chat is already connected, and your bot is @fixture-agent. Just carry on.');
  const neutral = await handoff(unbound.contact, 'HJKLMNPQ');
  assert.equal(neutral.layer, 'handoff-already');
  assert.equal(neutral.reply, 'No conversation was moved. You can carry on here.');
  const unreadableBinding = 'owner:' + unbound.contact;
  await f.putKV(unreadableBinding, 'invalid_handle');
  const unavailable = await handoff(unbound.contact, 'HRSTUVWX');
  assert.equal(unavailable.reply, neutral.reply);
  assert.equal(await f.getKV(unreadableBinding), 'invalid_handle');
  assert.deepEqual(f.outgoing, []);
});

test('standalone Join code feedback distinguishes absent records from lookup failure without classifying ordinary input', async t => {
  const questions = [];
  let claimBusy = false;
  const f = await fixture(t, {
    bindings: { INTERCONTEXT_NETWORK: 'off', OPENROUTER_API_KEY: 'fixture-key', TEXT_MODEL: 'fixture/router', SELF_ORIGIN: origin },
    modelAnswer(messages) {
      questions.push(messages.at(-1)?.content || '');
      return JSON.stringify({ say: 'Ordinary input was answered.', calls: [], lang: 'en' });
    },
    joinClaim: async () => claimBusy
      ? Response.json({ error: 'temporarily_unavailable' }, { status: 503 })
      : Response.json({ ok: true, already: true, handle: 'fixture-agent' }),
  });
  const { contact } = (await browser(f, 'join-code-feedback')).principal;
  const thread = contact + '|enam';
  await f.thread(thread, 'setLang', 'en');
  const send = text => f.thread(thread, 'inbound', contact, text, null);
  const missing = await send('JABCD22');
  assert.match(missing.reply, /couldn't find that confirmation code here/);
  assert.deepEqual(questions, []);
  await f.putKV('code:JABCD22', 'unreadable fixture');
  const unavailable = await send('JABCD22');
  assert.match(unavailable.reply, /couldn't verify the confirmation code right now/);
  assert.deepEqual(questions, []);
  assert.equal(await f.getKV('code:JABCD22'), 'unreadable fixture');

  for (const text of ['NASA77', 'JACKMAN', 'JABCD12', 'jabcd22']) {
    const reply = await send(text);
    assert.match(reply.reply, /Ordinary input was answered/);
  }
  await f.putKV('code:JABCD22', JSON.stringify({ node: 'fictional-event' }));
  assert.match((await send('JABCD22')).reply, /Ordinary input was answered/);
  const claimCodes = () => f.joinRequests.filter(req => req.path === '/join/api/claim').map(req => req.body.code);
  assert.deepEqual(claimCodes(), []);

  await f.putKV('code:JABCD22', JSON.stringify({ join: true }));
  await f.putKV('code:JBCDEFG', JSON.stringify({ join: true }));
  claimBusy = true;
  assert.match((await send('JABCD22')).reply, /couldn't verify the confirmation code right now/);
  claimBusy = false;
  for (const text of ['jabcd22', 'JBCDEFG']) {
    assert.match((await send(text)).reply, /already being built or done/);
  }
  assert.deepEqual(claimCodes(), ['JABCD22', 'JABCD22', 'JBCDEFG']);
});

test('standalone held replies stay on their signed-in contact and stop recovering after reset', async t => {
  const f = await fixture(t, { bindings: { INTERCONTEXT_NETWORK: 'off' } });
  const newSession = () => f.http('/identity/session', { method: 'POST', body: {} });
  const session = await newSession(), other = await newSession();
  const cookie = result => result.headers.get('set-cookie').split(';', 1)[0];
  const { principal: { contact } } = await session.json();
  const name = contact + '|enam';
  const id = crypto.randomUUID(), key = 'web:reply:' + contact + ':' + id;
  const held = async (result, body) => {
    const res = await f.http('/__test/relay/held', { method: 'POST', cookie: cookie(result),
      headers: { 'x-test-real-contact': '1' }, body });
    assert.equal(res.status, 200);
    return res.json();
  };
  const item = { text: 'Fictional original reply', missed: true, replyKey: key, replyOwner: contact, replyGeneration: null };
  await f.thread(name, 'keepPersonalWebReply', item);
  await f.thread(name, 'connTakeOver', { inbox: [{ text: 'Fictional network row', pair: 'fixture' }] });
  assert.deepEqual(await held(other, { reply_id: id }), { recovery: {} });
  assert.deepEqual(await held(session, { reply_id: id }), { recovery: { text: item.text } });
  assert.deepEqual(await held(session, {}), {});
  await f.thread(name, 'keepPersonalWebReply', item);
  await f.putKV(key, JSON.stringify({ text: item.text, generation: null }));
  await f.thread(name, 'reset');
  await f.thread(name, 'keepPersonalWebReply', item);
  assert.deepEqual(await held(session, { reply_id: id }), { recovery: {} });
  assert.deepEqual(await held(session, {}), {});
  const left = await f.thread(name, 'connHandOver');
  assert.deepEqual(left.inbox, [{ text: 'Fictional network row', pair: 'fixture' }]);
});

test('standalone channel callbacks reach isolated personal conversations and reply through local provider doubles', async t => {
  const secret = 'local-robot-secret';
  const f = await fixture(t, { bindings: { INTERCONTEXT_NETWORK: 'off', HARNESS: 'on', OPENROUTER_API_KEY: 'fixture-key',
    DINGTALK_APP_KEY: 'local-app', DINGTALK_APP_SECRET: secret, TEXT_MODEL: 'fixture/router', SELF_ORIGIN: origin },
    modelAnswer(messages) {
      const tag = messages.at(-1)?.content?.match(/NEWEST MESSAGE: (channel-fixture-\w+)/)?.[1];
      return JSON.stringify({ say: tag ? 'reply-' + tag : '', calls: [], lang: 'en' });
    },
  });
  const real = { 'x-test-real-contact': '1' };
  const markers = new Map();
  for (const [channel, recipient] of [['imessage', '+12025550161'], ['whatsapp', '+12025550162']]) {
    const text = 'channel-fixture-' + channel;
    assert.equal((await f.http('/__test/relay/loop', { method: 'POST', headers: { ...real, 'x-bridge-secret': 'runtime-loop-verification' },
      body: { event: 'message_inbound', webhook_id: crypto.randomUUID(), contact: recipient, channel, text } })).status, 200);
    markers.set(channel, await f.getKV('loop:' + channel + ':' + recipient));
  }
  assert.equal((await f.http('/__test/relay/feishu', { method: 'POST', headers: real, body: feishuMessage('p2p', 'channel-fixture-feishu') })).status, 200);
  markers.set('feishu', await f.getKV('feishu:runtime-feishu-user'));
  const timestamp = String(Date.now());
  assert.equal((await f.http('/__test/relay/dingtalk', { method: 'POST', headers: { ...real, timestamp, sign: createHmac('sha256', secret).update(timestamp + '\n' + secret).digest('base64') },
    body: { msgId: 'personal-test', msgtype: 'text', robotCode: 'local-app', conversationType: '1', conversationId: 'fixture-chat', senderStaffId: 'fixture-member', senderCorpId: 'fixture-corp', text: { content: 'channel-fixture-dingtalk' } } })).status, 200);
  markers.set('dingtalk', await f.getKV('dingtalk:fixture-member'));
  f.setWxkfMessages([{ msgid: 'fixture-wxkf', origin: 3, send_time: Math.floor(Date.now() / 1000), open_kfid: 'runtime-kf', external_userid: 'runtime-wx-user', msgtype: 'text', text: { content: 'channel-fixture-wxkf' } }]);
  const cb = wxkfCallback();
  assert.equal((await f.http(cb.path, { method: 'POST', raw: true, headers: { ...real, 'content-type': 'application/xml' }, body: cb.body })).status, 200);
  markers.set('wxkf', await f.getKV('wxkf:runtime-wx-user'));
  const mail = await f.http('/__test/email', { method: 'POST', raw: true, body: 'Subject: personal fixture\r\n\r\nchannel-fixture-email' });
  const { reply } = await mail.json();
  assert.equal(reply, 'sender@example.invalid');
  markers.set('email', await f.getKV('email:sender@example.invalid'));
  assert.ok([...markers.values()].every(Boolean), JSON.stringify([...markers.keys()].filter(k => !markers.get(k))));
  assert.equal(new Set(markers.values()).size, markers.size);
  for (const [channel, contact] of markers) {
    if (channel !== 'email') {
      for (let attempt = 0; attempt < 40; attempt++) {
        if (f.outgoing.some(r => new URL(r.url).hostname !== 'openrouter.ai' && r.body.includes('reply-channel-fixture-' + channel))) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.ok(f.outgoing.some(r => new URL(r.url).hostname !== 'openrouter.ai' && r.body.includes('reply-channel-fixture-' + channel)), channel + ' provider received its own reply');
    }
    const transcript = await f.thread(contact + '|enam', 'fullTurns');
    assert.ok(transcript.some(row => row.speaker !== 'user' && row.text.includes('reply-channel-fixture-' + channel)), channel + ' persisted reply');
    assert.deepEqual(await f.thread(contact + '|enam', 'nodesOf'), []);
  }
});

const identity = (name) => ({
  id: `feishu:runtime-app:${name}`, provider: 'feishu',
  contact: `web-f${name}`, label: `飞书 ${name}`,
});

test('Relay owner lookup preserves an unreadable binding and succeeds when retried after recovery', async t => {
  const f = await fixture(t);
  const contact = 'web-owner-lookup';
  const key = 'owner:' + contact;
  const lookup = (value) => f.http('/__test/relay/admin/owner?contact=' + value, {
    headers: { 'x-relay-key': 'runtime-operations-key' },
  });
  await f.putKV(key, 'invalid_handle');
  const unavailable = await lookup(contact);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: 'identity_unavailable' });
  assert.equal(await f.getKV(key), 'invalid_handle');

  await f.putKV(key, 'owner-bot');
  const recovered = await lookup(contact);
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), { contact, handle: 'owner-bot' });
  assert.equal((await lookup('a'.repeat(81))).status, 400);
});

test('the held HTTP feed pages connection cards and leaves gathering invitations to their own flow', async t => {
  const f = await fixture(t, { bindings: { CONN_SYNC: 'on' } });
  const session = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = session.headers.get('set-cookie').split(';', 1)[0];
  const { principal } = await (await f.http('/__test/principal', { cookie })).json();
  const name = 'cev|c:' + principal.contact;
  async function log(op, ...args) {
    const res = await f.http('/__test/thread', { method: 'POST', body: { name, op, args } });
    assert.equal(res.status, 200);
    return (await res.json()).result;
  }
  const ids = Array.from({ length: 10 }, (_, i) => 'peer-' + i);
  for (const id of ids) await log('cevPut', id, { handle: id, name: id, dir: 'in', state: 'wait' });
  await log('cevPut', 'g:abcdef1234', { kind: 'gather', dir: 'in', state: 'wait' });
  async function poll() {
    const res = await f.http('/__test/relay/held', { method: 'POST', cookie, body: {}, headers: { 'x-test-real-contact': '1' } });
    assert.equal(res.status, 200);
    return (await res.json()).people || [];
  }
  const first = await poll(), second = await poll();
  assert.deepEqual([first.length, second.length], [8, 2]);
  assert.deepEqual([...first, ...second].map(row => row.id).sort(), ids);
  assert.deepEqual(await poll(), []);
  const { items } = await log('cevRead');
  assert.equal(items.find(row => row.kind === 'gather').notified, false);
});

test('creating a gathering respects the selected recipients and preserves legacy Mutuals-first requests', async t => {
  const f = await fixture(t, { bindings: { CONN_SYNC: 'on', AGENT_INBOX: 'on' } });
  const session = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = session.headers.get('set-cookie').split(';', 1)[0];
  const { principal } = await (await f.http('/__test/principal', { cookie })).json();
  const owner = 'c:' + principal.contact;
  for (const pk of ['fixture-alder', 'fixture-beech']) {
    await f.putKV('agentkeyof:' + pk, 'fixture-key');
    await f.thread('conn|' + [owner, pk].sort().join('|'), 'connJoinOpen', owner, pk, {
      [owner]: { name: 'Host' }, [pk]: { name: pk, handle: pk },
    }, 'gather:fixture');
  }
  const post = (options) => f.http('/__test/relay/conn/gather', {
    method: 'POST', cookie, headers: { 'x-test-real-contact': '1' },
    body: { title: 'Fixture walk', mutuals_first: true, ...options },
  });
  const picked = await (await post({ invite: ['fixture-alder', 'fixture-alder'], when: '12:00' })).json();
  assert.deepEqual(picked.g.invited.map(p => p.handle), ['fixture-alder']);
  for (const pk of ['fixture-alder', 'fixture-beech']) {
    const { items } = await f.thread('cev|' + pk, 'cevRead');
    assert.equal(items.some(it => it.id === 'g:' + picked.g.id), pk === 'fixture-alder');
  }
  const none = await (await post({ invite: [] })).json();
  assert.deepEqual(none.g.invited, []);
  const bad = await post({ invite: ['fixture-alder', 'fixture-unknown'] });
  assert.equal(bad.status, 409);
  assert.deepEqual(await bad.json(), { error: 'not_picked', handles: ['fixture-unknown'] });
  const legacy = await (await post({})).json();
  assert.deepEqual(legacy.g.invited.map(p => p.handle).sort(), ['fixture-alder', 'fixture-beech']);
  const dinner = await (await post({ invite: ['fixture-alder'], when: '19:00' })).json();
  const notes = JSON.parse(await f.getKV('agentbox:fixture-alder'));
  for (const g of [picked.g, dinner.g]) {
    assert.ok(notes.some(n => n.text.includes(`[[gather:${g.id}]]`) && n.text.includes(g.when)));
  }
  const added = await f.http('/__test/relay/conn/gather/invite', {
    method: 'POST', cookie, headers: { 'x-test-real-contact': '1' }, body: { gid: picked.g.id, handles: ['fixture-beech'] },
  });
  assert.equal(added.status, 200);
  assert.ok(JSON.parse(await f.getKV('agentbox:fixture-beech')).some(n => n.text.includes(`[[gather:${picked.g.id}]]`)));
});

test('the invitation ID sent to the real RSVP HTTP entrypoint joins only lunch and survives restart', async t => {
  const f = await fixture(t, { bindings: { CONN_SYNC: 'on' } });
  const session = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = session.headers.get('set-cookie').split(';', 1)[0];
  const { principal } = await (await f.http('/__test/principal', { cookie })).json();
  const pk = 'c:' + principal.contact;
  const ids = ['1111111111', '2222222222'];
  for (const [i, id] of ids.entries()) await f.thread('gather|' + id, 'gCreate', {
    id, owner: { pk: 'fixture-host', name: 'Host' }, title: 'Same gathering', when: i ? '19:00' : '12:00',
    invite: [{ pk, name: 'Guest' }],
  });
  const res = await f.http('/__test/relay/conn/act', {
    method: 'POST', cookie, headers: { 'x-test-real-contact': '1' }, body: { gid: ids[0], act: 'go' },
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).g.id, ids[0]);
  await f.restart();
  for (const [i, id] of ids.entries()) {
    const g = await f.thread('gather|' + id, 'gGet');
    assert.equal(g.members.some(m => m.pk === pk), i === 0);
    assert.equal(g.invited.find(m => m.pk === pk).st, i ? 'wait' : 'yes');
  }
});

test('a gathering capacity update persists FIFO admission and the alarm opens the promoted member’s pairs', async t => {
  const f = await fixture(t, { bindings: { CONN_SYNC: 'on', GATHER_CAPACITY_FIFO: 'on' } });
  const session = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = session.headers.get('set-cookie').split(';', 1)[0];
  const { principal } = await (await f.http('/__test/principal', { cookie })).json();
  const owner = 'c:' + principal.contact;
  const gid = '012345abcd', group = 'gather|' + gid;
  const person = pk => ({ pk, name: pk });
  await f.thread(group, 'gCreate', { id: gid, owner: person(owner), size: 2, title: 'Fixture study group',
    when: new Date(Date.now() + 3 * 3600000).toISOString() });
  for (const pk of ['fixture-first', 'fixture-next', 'fixture-last']) await f.thread(group, 'gAsk', person(pk), '');
  const res = await f.http('/__test/relay/conn/gather/update', { method: 'POST', cookie,
    headers: { 'x-test-real-contact': '1' }, body: { gid, size: 3 } });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).g.waitlist.map(w => w.handle), ['fixture-last']);
  assert.equal((await f.thread(group, 'gAsk', person('fixture-later'), '')).kind, 'waiting');
  const pair = pk => 'conn|' + [pk, 'fixture-next'].sort().join('|');
  const until = Date.now() + 12000;
  while ((await f.thread(group, 'gGet')).members.some(m => m.promotion) && Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  for (const pk of [owner, 'fixture-first']) assert.equal((await f.thread(pair(pk), 'connGet'))?.state, 'open');
  assert.equal(await f.thread(pair('fixture-later'), 'connGet'), null);
  const row = (await f.thread('cev|fixture-next', 'cevRead')).items.find(r => r.id === 'g:' + gid);
  assert.equal(row.state, 'open');
  await f.restart();
  const g = await f.thread(group, 'gGet');
  assert.deepEqual(g.members.map(m => m.pk), [owner, 'fixture-first', 'fixture-next']);
  assert.ok(g.members.every(m => !m.promotion));
  const cancel = await f.http('/__test/relay/conn/act', { method: 'POST', cookie,
    headers: { 'x-test-real-contact': '1' }, body: { gid, act: 'cancel' } });
  assert.equal(cancel.status, 200);
  const inbox = 'cev|fixture-next';
  const closed = (await f.thread(inbox, 'cevRead')).items.find(r => r.id === row.id);
  assert.equal(closed.state, 'closed');
  assert.ok(closed.rev > row.rev);
  await f.thread(inbox, 'cevPut', row.id, row);
  const afterLateAdmission = await f.thread(inbox, 'cevRead');
  assert.equal(afterLateAdmission.items.find(r => r.id === row.id).state, 'closed');
  assert.equal(afterLateAdmission.seq, closed.seq);
});

test('concurrent cron triggers for one event produce one completed matching run', async (t) => {
  const f = await fixture(t);
  const node = 'fixture-match-event';
  async function thread(op, ...args) {
    const res = await f.http('/__test/thread', { method: 'POST', body: { name: '_match', op, args } });
    assert.equal(res.status, 200);
    return (await res.json()).result;
  }
  const replies = await Promise.all(Array.from({ length: 12 }, () => thread('matchCron', { node, gap: 10, beat: 60 })));
  const accepted = replies.filter((reply) => reply.run);
  assert.equal(accepted.length, 1);
  const id = accepted[0].run;
  let record;
  for (let attempt = 0; attempt < 100; attempt++) {
    record = await thread('matchGet', id, node);
    if (record?.state === 'done' || record?.state === 'failed') break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.equal(record?.state, 'done', JSON.stringify(record));
  assert.equal(record.tries, 1);
  assert.deepEqual(record.report.proposals, []);
  assert.equal((await thread('matchGet', null, node)).id, id);
});

test('the published card and document routes serve existing data and keep answers private to the signed link', async (t) => {
  const f = await fixture(t);
  const id = 'abcdef012345';
  const prefix = '/__test/relay';
  const contact = 'web-kfixture01';
  await f.putKV(`deck:${id}`, JSON.stringify({ hant: true, cards: [
    { name: 'Fixture', point: '欢迎', html: '<div>欢迎</div>' },
  ] }));
  await f.putKV(`doc:${id}`, JSON.stringify({ title: 'Fixture', md: '# Fixture document' }));
  const token = await cardPageSeal({ OPS_KEY: 'runtime-operations-key' }, { contact, match: 'fixture-match', deck: id, zh: true });
  const page = (query = '') => f.http(`${prefix}/d/${id}${query}`);
  const publicPage = await page('?a=expired');
  assert.equal(publicPage.status, 200);
  assert.equal(publicPage.headers.get('cache-control'), 'public, max-age=300');
  assert.doesNotMatch(await publicPage.text(), /class="ans"/);
  const privatePage = await page(`?a=${token}`);
  const html = await privatePage.text();
  assert.equal(privatePage.headers.get('cache-control'), 'private, no-store');
  assert.match(html, /class="ans"/);
  assert.match(html, /歡迎/);
  const sheet = await page('?sheet=0&render=1&foot=Footer');
  const sheetHtml = await sheet.text();
  assert.match(sheetHtml, /class="ft">Footer</);
  assert.match(sheetHtml, /歡迎/);
  const answer = (a) => f.http(`${prefix}/d/${id}/answer`, {
    method: 'POST', body: { a, act: 'yes' }, headers: { 'x-test-real-contact': '1' },
  });
  assert.equal((await answer('expired')).status, 403);
  const answered = await answer(token);
  assert.equal(answered.status, 200);
  // The real contact thread can answer the tap even after its matching suggestion has expired.
  assert.match((await answered.json()).text, /已经|已經|expired/);
  for (const path of ['md', 'doc']) {
    const doc = await f.http(`${prefix}/${path}/${id}`);
    assert.equal(doc.status, 200);
    assert.match(await doc.text(), /<h1>Fixture document<\/h1>/);
  }
  const source = await f.http(`${prefix}/md/${id}.md`);
  assert.match(source.headers.get('content-disposition'), /attachment/);
  assert.equal(await source.text(), '# Fixture document');
  assert.equal((await f.http(`${prefix}/d/0000000000`)).status, 404);
});

test('the signed DingTalk webhook sends the welcome text then an actionable card to the same member', async (t) => {
  const secret = 'local-robot-secret';
  const f = await fixture(t, { bindings: { DINGTALK_APP_KEY: 'local-app', DINGTALK_APP_SECRET: secret } });
  const timestamp = String(Date.now());
  const headers = { timestamp, sign: createHmac('sha256', secret).update(`${timestamp}\n${secret}`).digest('base64') };
  const body = { msgId: 'welcome-fixture', msgtype: 'text', text: { content: '测试入群欢迎' },
    robotCode: 'local-app', conversationType: '1', conversationId: 'fixture-chat', senderStaffId: 'fixture-member' };
  const send = () => f.http('/__test/relay/dingtalk', { method: 'POST', headers, body });
  const unsigned = await f.http('/__test/relay/dingtalk', { method: 'POST', body });
  assert.equal(unsigned.status, 200, 'the provider verifies callback URLs without a signature');
  assert.equal(f.outgoing.length, 0);
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  const deliveries = f.outgoing.filter((r) => r.url.endsWith('/oToMessages/batchSend')).map((r) => JSON.parse(r.body));
  assert.deepEqual(deliveries.map((r) => r.msgKey), ['sampleText', 'sampleActionCard5']);
  assert.deepEqual(deliveries.map((r) => r.userIds), [['fixture-member'], ['fixture-member']]);
  assert.match(JSON.parse(deliveries[0].msgParam).content, /欢迎来到/);
  const card = JSON.parse(deliveries[1].msgParam);
  assert.match(decodeURIComponent(card.actionURL1), /现在在讲什么/);
  assert.equal(card.actionURL5, 'https://aie.and.bot/');
});

test('a signed DingTalk reply keeps the quoted bot message on the same private contact queue', async (t) => {
  const secret = 'local-robot-secret';
  const f = await fixture(t, { bindings: { DINGTALK_APP_KEY: 'local-app', DINGTALK_APP_SECRET: secret } });
  const timestamp = String(Date.now());
  const headers = { timestamp, sign: createHmac('sha256', secret).update(`${timestamp}\n${secret}`).digest('base64') };
  const body = { msgId: 'fixture-reply', msgtype: 'text', robotCode: 'local-app', chatbotUserId: 'fixture-robot',
    conversationType: '1', conversationId: 'fixture-chat', senderStaffId: 'fixture-member', senderCorpId: 'fixture-corp',
    text: { content: 'Tell me more', isReplyMsg: true, repliedMsg: {
      senderId: 'fixture-robot', msgType: 'picture', content: { text: 'A fixture slide' },
    } } };
  const wrongApp = await f.http('/__test/relay/dingtalk', { method: 'POST', headers, body: { ...body, robotCode: 'other-app' } });
  assert.equal(wrongApp.status, 401);
  const response = await f.http('/__test/relay/dingtalk', { method: 'POST', headers, body });
  assert.equal(response.status, 200);
  const { queueEntries } = await (await f.http('/__test/probes')).json();
  assert.equal(queueEntries.length, 1);
  const { args } = queueEntries[0];
  assert.match(args[1], /A fixture slide/);
  assert.deepEqual(args[6].quote, { said: 'A fixture slide', mine: true, pic: true });
  assert.equal(args[6].chat, 'fixture-chat');
});

test('the personal harness shows a translated handle receipt with the original handle', async (t) => {
  const f = await fixture(t, {
    bindings: { INTERCONTEXT_NETWORK: 'off', OPENROUTER_API_KEY: 'fixture', CTX_JUDGE: 'off' },
    modelAnswer(messages) {
      if (messages[0].content.startsWith('Translate only displayText')) return '사용자 이름은 이미 @fixture 입니다.';
      return JSON.stringify({ calls: [{ tool: 'set_handle', args: { handle: 'fixture' } }] });
    },
  });
  const contact = 'web-fixture-translate';
  const response = await f.http('/__test/thread', { method: 'POST', body: {
    name: contact, op: 'hDecide', args: [contact, '제 사용자 이름을 확인해 주세요.', null, { log: [] }, [], 'fixture', null, null],
  } });
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).result.reply, '사용자 이름은 이미 @fixture 입니다.');
});

test('the real conversation harness fills an empty answer from a completed tool and prefers an existing reply', async (t) => {
  let step = 0, existing = '';
  const receipts = [];
  const f = await fixture(t, {
    bindings: { OPENROUTER_API_KEY: 'local-model-only', RECEIPTS: 'on', CTX_JUDGE: 'off' },
    modelAnswer(messages) {
      if (messages[0].content.startsWith('You answer one message')) {
        receipts.push(messages.at(-1).content);
        return 'Your agent is still in setup.';
      }
      return JSON.stringify(step++ === 0
        ? { calls: [{ tool: 'status', args: {} }], say: '' }
        : { calls: [], say: existing });
    },
  });
  async function turn(name) {
    step = 0;
    const response = await f.http('/__test/thread', { method: 'POST', body: {
      name, op: 'hDecide', args: [name, 'What is my status?', null, { log: [] }, [], null, null, null],
    } });
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).result.reply;
  }
  assert.equal(await turn('web-fixture-empty'), 'Your agent is still in setup.');
  assert.equal(receipts.length, 1);
  assert.match(receipts[0], /not built: they are in setup/);
  existing = 'Already answered.';
  assert.equal(await turn('web-fixture-answered'), existing);
  assert.equal(receipts.length, 1);
});

test('PersonAgent rename checks distinguish available, occupied and unreadable profiles', async t => {
  const f = await fixture(t);
  const headers = { 'x-test-real-person': '1', 'x-relay-key': 'runtime-operations-key' };
  const post = (route, body) => f.http('/__test/relay/admin/' + route, { method: 'POST', headers, body });
  for (const handle of ['fixture-one', 'fixture-two']) {
    await f.person(handle, 'loadAll', { kv: { profile: { handle } }, chunks: [] });
  }
  const retry = { id: 'fixture-one', to: 'fixture-retry' };
  const free = { id: 'fixture-two', to: 'fixture-free' };
  const taken = { id: 'fixture-one', to: 'fixture-two' };
  const missing = { id: 'fixture-missing', to: 'fixture-spare' };
  await f.person(retry.to, 'failNextProfileCheck');
  const result = await (await post('rename-bulk', { pairs: [retry, free, taken, missing] })).json();
  assert.equal(result.written, 1);
  assert.equal(JSON.parse(await f.getKV('handles')).byShown[free.to], free.id);
  assert.deepEqual(Object.fromEntries(result.refused.map(r => [r.to, r.why])), {
    [taken.to]: 'bot', [retry.to]: 'profile_check_unavailable', [missing.to]: 'not_found',
  });
  await f.person(retry.to, 'failNextProfileCheck');
  assert.equal((await post('rename', { ...retry, admin: true })).status, 503);
  assert.equal((await f.rpc('handleStatus', { handle: retry.to })).heldFor, undefined);
  assert.equal(JSON.parse(await f.getKV('handles')).byShown[retry.to], undefined);
  assert.equal((await (await post('rename-bulk', { pairs: [retry] })).json()).written, 1);
  assert.equal(JSON.parse(await f.getKV('handles')).byShown[retry.to], retry.id);
});

test('Relay returns 404 for a missing profile and 503 for a native profile storage failure', async t => {
  const f = await fixture(t, { bindings: { SCENE_PAGES: 'on' } });
  const handle = 'fixture-profile';
  const missing = 'fixture-profile-missing';
  await f.person(handle, 'loadAll', { kv: { profile: { handle, name: 'Fixture' } }, chunks: [] });
  const ordinary = { 'x-test-real-person': '1' };
  const admin = { ...ordinary, 'x-relay-key': 'runtime-operations-key' };
  const request = (path, options = {}) => f.http('/__test/relay' + path, { ...options, headers: options.headers || ordinary });
  const paths = [
    [h => `/a/${h}/profile`, {}],
    [h => `/a/${h}/card`, {}],
    [h => `/a/${h}/card`, { headers: admin }],
    [h => `/a2a/${h}`, { method: 'POST', body: {} }],
    [h => `/a/${h}/visit`, { method: 'POST', body: {} }],
    [h => `/a/${h}/downloads`, {}],
    [h => `/a/${h}/scene-lang`, { method: 'POST', body: {} }],
    [h => `/a/${h}/look`, { method: 'PUT', headers: admin, body: { look: null } }],
    [h => `/admin/scene-spec/${h}`, { method: 'POST', headers: admin, body: { dry: false } }],
    [h => `/admin/sources/${h}?crawl_merge=1`, { headers: admin }],
    [h => `/admin/prep/${h}/from-bot`, { method: 'POST', headers: admin, body: {} }],
  ];
  for (const [path, options] of paths) {
    assert.equal((await request(path(missing), options)).status, 404, path(missing));
    await f.person(handle, 'failNextProfileRead');
    const response = await request(path(handle), options);
    assert.equal(response.status, 503, path(handle));
    assert.equal((await response.json()).error, 'profile_check_unavailable');
  }
  assert.equal((await request(`/a/${handle}/profile`)).status, 200);
  assert.deepEqual(await (await request(`/admin/sources/${handle}?crawl_merge=1`, { headers: admin })).json(), { crawl_merge: 1 });
  assert.deepEqual(await f.person(handle, 'profile'), { handle, name: 'Fixture' });
  assert.equal(await f.getKV(`prep:${handle}`), null);
});

test('PersonAgent source writes and copies retain whole texts and keep mail local to its owner', async t => {
  const f = await fixture(t);
  const handle = 'author-fixture';
  const call = (op, ...args) => f.person(handle, op, ...args);
  const source = { id: 'S1', label: 'Notes', url: 'https://example.invalid/notes', text: 'Initial text.' };
  await call('ingest', { handle, name: 'Fixture', sources: [source] });
  assert.equal((await call('sourcesWhole'))[0].text, 'Initial text.');
  await call('addSources', [{ label: 'Work', url: 'https://example.invalid/work', text: 'Added.' }]);
  await call('replaceSource', { ...source, text: 'Replacement.' });
  await call('extendSource', { ...source, text: 'Another paragraph.' });
  const mail = await call('ping', { why_you: ['Sample work'], note: 'A fixture note' });
  assert.equal(mail.queued, true);
  const copy = await call('dumpAll');
  await f.person('copied-fixture', 'loadAll', copy);
  await f.restart();
  for (const key of [handle, 'copied-fixture']) {
    const rows = await f.person(key, 'sourcesWhole');
    assert.deepEqual(rows.map(r => [r.id, r.text]), [['S1', 'Replacement.\n\nAnother paragraph.'], ['S2', 'Added.']]);
  }
  assert.deepEqual((await call('mailbox')).map(m => m.id), [mail.id]);
  assert.deepEqual(await f.person('copied-fixture', 'mailbox'), []);
});

// 11-30 (neu.rip /context, the user: 修复直接开): the owner takes a source out on their settings page, a prepared one too
test('PersonAgent sourceDrop: the source keeps its place, its text becomes the removal note, nothing of it is searched', async t => {
  const f = await fixture(t);
  const handle = 'drop-fixture';
  const call = (op, ...args) => f.person(handle, op, ...args);
  await call('ingest', { handle, name: 'Drop Fixture', sources: [
    { id: 'S1', label: 'Post', url: 'https://example.invalid/post', text: 'Quokka research notes from the field.' },
    { id: 'S2', label: 'Post', url: 'https://example.invalid/other', text: 'Kept text about wombats.' },
  ] });
  // a prepared source (origin prebuilt) is the owner's to take out too
  const p = await call('profile');
  await call('patchProfile', { sourceIndex: p.sourceIndex.map((x) => x.id === 'S1' ? { ...x, origin: 'prebuilt' } : x) });
  assert.ok((await call('textSearch', 'quokka')).length, 'searchable before');
  const r = await call('sourceDrop', 'http://www.example.invalid/post/', 'en');
  assert.deepEqual(r, { id: 'S1', removed: true });
  const whole = Object.fromEntries((await call('sourcesWhole')).map((x) => [x.id, x.text]));
  assert.equal(whole.S1, '(They removed this document.)');
  assert.equal(whole.S2, 'Kept text about wombats.', 'the other source with the same label is untouched');
  assert.equal((await call('textSearch', 'quokka')).length, 0);
  assert.deepEqual((await call('profile')).sourceIndex.map((x) => x.id), ['S1', 'S2'], 'it keeps its place');
  await assert.rejects(call('sourceDrop', 'https://example.invalid/nowhere'), 'an address it does not hold');
  await f.restart();
  assert.equal(Object.fromEntries((await call('sourcesWhole')).map((x) => [x.id, x.text])).S1, '(They removed this document.)');
});

test('PersonAgent keeps event-specific prompts and repairs a digest stored with the old default event name', async t => {
  const f = await fixture(t);
  const handle = 'archive-fixture', event = 'fixture-event';
  await f.putKV('node:' + event, JSON.stringify({ name: 'Fixture Event', archive: {
    speakers: [{ handle: 'invited', name: 'Allowed Speaker' }, { handle: 'hidden', name: 'Hidden Speaker' }],
  } }));
  await f.person(handle, 'loadAll', { kv: {
    profile: { handle, name: 'Fixture Event', event, kind: 'archive' },
    'digest:v2': { summary: 'Fixture research.\nNeurIPS 2026: talks.' },
  } });
  assert.equal((await f.person(handle, 'digest')).summary, 'Fixture research.\nfixture-event: talks.');
  const { text } = await f.person(handle, 'selfPrompt', false, { invited: {} });
  assert.match(text, /@invited Allowed Speaker/);
  assert.doesNotMatch(text, /Hidden Speaker/);
  assert.match(text, /Never retype its time, room or title/);
  assert.match(text, /never suggest asking a speaker's bot about the talk/);
});

test('PersonAgent answers with only approved passages when its model asks to open a pending item', async t => {
  const prompts = [];
  const personModel = 'fixture/person-model';
  const f = await fixture(t, {
    bindings: { OPENROUTER_API_KEY: 'fixture', TEXT_MODEL: 'fixture-model', PERSON_MODEL: personModel, PREFETCH: 'off' },
    modelAnswer(messages) {
      prompts.push(messages[0].content);
      return prompts.length === 1 ? '[[LOOKUP: item: C2]]' : 'Approved answer [S1].';
    },
  });
  const handle = 'ask-fixture';
  const items = [
    { id: 'C1', source_id: 'S1', kind: 'note', read: 'db', title: 'Approved item' },
    { id: 'C2', source_id: 'S2', kind: 'note', read: 'db', title: 'Hidden item', check: true },
  ];
  await f.person(handle, 'loadAll', { kv: {
    profile: { handle, name: 'Fixture', sourceIndex: items.map(it => ({ id: it.source_id, label: it.title })) },
    'prompt:self': { text: 'Fixture voice', at: new Date().toISOString(), v: 5 },
    'persona:v2': {}, 'style:v5': 'Fixture voice', 'catalog:v2': { items },
  }, chunks: items.map(it => ({
    source_id: it.source_id, project: it.title, url: '', idx: 0, role: 'self', vec: '[1]', text: it.title + ' body',
  })) });
  const answer = await f.person(handle, 'ask', 'Explain the note', [], '', null, { grant: { level: 'all' } });
  assert.equal(prompts.length, 2);
  const calls = f.outgoing.filter(call => new URL(call.url).hostname === 'openrouter.ai');
  assert.deepEqual(calls.map(call => JSON.parse(call.body).model), [personModel, personModel]);
  for (const prompt of prompts) {
    assert.match(prompt, /Approved item body/);
    assert.doesNotMatch(prompt, /Hidden item/);
  }
  assert.deepEqual(answer.lookup, [{ target: 'item: C2', found: false }]);
  assert.deepEqual(answer.citations.map(c => c.id), ['S1']);
  assert.deepEqual(answer.retrieval.hits.map(c => c.id), ['S1']);
  assert.equal(answer.answer, 'Approved answer [S1].');
});

test('PersonAgent registry serializes membership, directory rows and display names across restart', async t => {
  const f = await fixture(t, { bindings: { DIR_SEED_EMPTY: 'on' } });
  await f.putKV('dir:full', '[]');
  const edit = (op, args) => f.person('_registry', 'registryEdit', op, args);
  await Promise.all(['alpha', 'beta'].map(handle => edit('upsert', { e: { handle }, vec: [1] })));
  await edit('patch', { handle: 'alpha', fields: { name: 'Updated' } });
  const first = JSON.parse(await f.getKV('dir')).sort((a, b) => a.handle.localeCompare(b.handle));
  assert.deepEqual(first.map(r => [r.handle, r.name]), [['alpha', 'Updated'], ['beta', undefined]]);
  await edit('members', { id: 'fixture-node', add: [{ handle: 'alpha' }] });
  await edit('shown', { id: 'alpha', to: 'new-alpha' });
  await f.restart();
  assert.equal((await edit('handles', {})).shown.alpha, 'new-alpha');
  const members = await edit('members', { id: 'fixture-node', add: [{ handle: 'beta' }] });
  assert.deepEqual(members.map(r => r.handle).sort(), ['alpha', 'beta']);
  await edit('remove', { handle: 'beta' });
  assert.deepEqual(JSON.parse(await f.getKV('dir')).map(r => r.handle), ['alpha']);
});

test('the admin directory reader follows a registry publication from legacy KV to chunks', async t => {
  const f = await fixture(t, { bindings: { DIR_CHUNK_PUBLISH: 'on' } });
  const legacy = [{ handle: 'fixture-original', name: 'Original', vec: [1, 0] }];
  await f.putKV('dir:full', JSON.stringify(legacy));
  const directorySize = async () => {
    const response = await f.http('/__test/relay/admin/attrs', {
      method: 'POST', body: { handles: [] },
      headers: { 'x-relay-key': 'runtime-operations-key', 'x-test-real-person': '1' },
    });
    assert.equal(response.status, 200);
    return (await response.json()).total;
  };
  assert.equal(await directorySize(), 1);
  await f.person('_registry', 'registryEdit', 'upsert', {
    e: { handle: 'fixture-added', name: 'Added' }, vec: [0, 1],
  });
  assert.equal(await directorySize(), 2);
  assert.deepEqual(JSON.parse(await f.getKV('dir:full')), legacy);
});

test('personal retrieval applies grants to persisted sources before returning evidence or answers', async (t) => {
  const f = await fixture(t);
  const handle = 'retrieval-fixture';
  const items = [
    { id: 'C1', source_id: 'S1', url: '', kind: 'paper' },
    { id: 'C2', source_id: 'S2', url: '', kind: 'note' },
    { id: 'C3', source_id: 'S3', url: '', kind: 'paper', check: 'confirm authorship' },
  ];
  const seeded = await f.http('/__test/person-fixture', { method: 'POST', body: {
    handle, snapshot: { kv: { 'catalog:v2': { items }, profile: { handle, name: 'Fixture' } },
      chunks: items.map((item) => ({
        source_id: item.source_id, project: item.source_id, url: '', idx: 0, role: 'self',
        text: 'Fixture ' + item.source_id, vec: '[1]',
      })),
    },
  } });
  assert.equal(seeded.status, 200);
  for (const [grant, expected] of [
    [undefined, []],
    [null, []],
    [{}, []],
    [{ level: 'none' }, []],
    [{ level: 'some', kinds: ['paper'], items: ['C3'] }, ['S1']],
    [{ level: 'some', items: ['c2'] }, ['S2']],
    [{ level: 'all' }, ['S1', 'S2']],
    [{ self: true }, ['S1', 'S2', 'S3']],
  ]) {
    const response = await f.http('/__test/person-retrieval', { method: 'POST', body: { handle, grant } });
    assert.equal(response.status, 200);
    const { evidence, result } = await response.json();
    assert.deepEqual(evidence.map(x => x.project).sort(), expected);
    assert.deepEqual(result.hits.map(x => x.source_id).sort(), expected);
  }
});

test('admin source routes preserve old chunks, whole-text backfills and the ops-key gate across restart', async (t) => {
  const f = await fixture(t);
  const handle = 'fixture-agent';
  const index = [{ id: 'S1', label: 'Paper', url: 'https://example.invalid/paper' }];
  const seeded = await f.http('/__test/person-fixture', { method: 'POST', body: {
    handle, snapshot: { kv: { profile: { handle, name: 'Fixture', sourceIndex: index } },
      chunks: [{ source_id: 'S1', project: 'Paper', url: index[0].url, idx: 0, role: 'self',
        text: '[Fixture · Paper · own]\nFrom an older chunk.', vec: '[]' }] },
  } });
  assert.equal(seeded.status, 200);
  const base = '/__test/relay/admin';
  const read = (path, key = true) => f.http(base + path, { headers: {
    'x-test-real-person': '1', ...(key ? { 'x-relay-key': 'runtime-operations-key' } : {}),
  } });
  const write = (text, force, key = true) => f.http(base + '/srctext/FIXTURE-agent', { method: 'POST',
    headers: { 'x-test-real-person': '1', ...(key ? { 'x-relay-key': 'runtime-operations-key' } : {}) },
    body: { sources: [{ id: 'S1', text }], force },
  });
  assert.equal((await read('/sources/FIXTURE-agent?full=1', false)).status, 401);
  assert.equal((await write('unauthorized', true, false)).status, 401);
  const old = await (await read('/srctext/FIXTURE-agent')).json();
  assert.equal(old.handle, handle);
  assert.equal(old.sources[0].stitched, true);
  assert.equal(old.sources[0].text, 'From an older chunk.');
  const pieces = await (await read('/sources/FIXTURE-agent?full=1')).json();
  assert.deepEqual(pieces.index, index);
  assert.equal(pieces.sources[0].pieces[0], '[Fixture · Paper · own]\nFrom an older chunk.');
  assert.deepEqual((await (await write('Complete source.', false)).json()).kept, ['S1']);
  assert.deepEqual((await (await write('Replay.', false)).json()).skipped, ['S1']);
  await f.restart();
  assert.equal((await (await read('/srctext/FIXTURE-agent')).json()).sources[0].text, 'Complete source.');
  assert.deepEqual((await (await write('Updated source.', true)).json()).kept, ['S1']);
  assert.equal((await (await read('/srctext/FIXTURE-agent')).json()).sources[0].text, 'Updated source.');
  assert.equal((await read('/sources/FIXTURE-agent/replace')).status, 404);
});

async function owner(f, name, handle = name) {
  const value = identity(name);
  const result = await f.rpc('importOwner', { identity: value, handle });
  assert.equal(result.ok, true, 'trusted legacy owner should be registered');
  return value;
}

async function browser(f, name) {
  const session = await f.rpc('createSession', { rateKey: `runtime-${name}` });
  assert.equal(session.ok, true);
  assert.ok(session.token, 'browser receives its independent bearer credential');
  assert.equal(session.principal.handle, null);
  return session;
}

async function bind(f, source, target) {
  const challenge = await f.rpc('begin', { identity: target, rateKey: target.id });
  assert.equal(challenge.ok, true);
  const preview = await f.rpc('preview', { identity: source, code: challenge.code });
  assert.equal(preview.ok, true);
  const confirmed = await f.rpc('confirm', { identity: source, code: challenge.code });
  assert.equal(confirmed.ok, true);
  return { challenge, confirmed };
}

test('real SQLite DO grants the existing bot only after the same owner previews and confirms', async (t) => {
  const f = await fixture(t);
  const a = await owner(f, 'alice');
  const b = await browser(f, 'target');
  const challenge = await f.rpc('begin', { identity: b.principal, rateKey: 'normal-bind' });
  assert.equal(challenge.ok, true);

  const premature = await f.rpc('confirm', { identity: a, code: challenge.code });
  assert.equal(premature.ok, false, 'knowing a code does not replace explicit confirmation');
  const before = await f.rpc('session', { token: b.token });
  assert.equal(before.principal.handle, null);

  const preview = await f.rpc('preview', { identity: a, code: challenge.code });
  assert.equal(preview.ok, true);
  assert.equal(preview.handle, 'alice');
  assert.equal(preview.target.provider, 'web');
  const result = await f.rpc('confirm', { identity: a, code: challenge.code });
  assert.equal(result.ok, true);
  const after = await f.rpc('session', { token: b.token });
  assert.equal(after.principal.handle, 'alice');
  assert.equal(after.principal.userId, result.userId);
});

test('concurrent owners cannot attach the same target to two bots in the real DO', async (t) => {
  const f = await fixture(t);
  const a = await owner(f, 'alice');
  const c = await owner(f, 'carol');
  const b = await browser(f, 'race-target');
  const challenge = await f.rpc('begin', { identity: b.principal, rateKey: 'race-bind' });
  assert.equal(challenge.ok, true);

  const previews = await Promise.all([a, c].map((source) => f.rpc('preview', { identity: source, code: challenge.code })));
  assert.equal(previews.filter((result) => result.ok).length, 1, 'exactly one owner can reserve the authorization preview');
  const confirmations = await Promise.all([a, c].map((source) => f.rpc('confirm', { identity: source, code: challenge.code })));
  assert.equal(confirmations.filter((result) => result.ok).length, 1, 'only the previewing owner can commit');
  const winner = confirmations.find((result) => result.ok);
  const current = await f.rpc('session', { token: b.token });
  assert.equal(current.principal.handle, winner.handle);
  const loser = winner.handle === 'alice' ? c : a;
  const lateImport = await f.rpc('importOwner', { identity: b.principal, handle: loser === a ? 'alice' : 'carol' });
  assert.equal(lateImport.ok, false, 'an existing target assignment cannot be silently overwritten');
});

test('a committed bind is idempotent and survives a full workerd restart', async (t) => {
  const f = await fixture(t);
  const a = await owner(f, 'alice');
  const b = await browser(f, 'persistent-target');
  const { challenge, confirmed } = await bind(f, a, b.principal);
  const duplicate = await f.rpc('confirm', { identity: a, code: challenge.code });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.userId, confirmed.userId);

  await f.restart();
  const restored = await f.rpc('session', { token: b.token });
  assert.equal(restored.ok, true);
  assert.equal(restored.principal.handle, 'alice');
  assert.equal(restored.principal.userId, confirmed.userId);
  const replay = await f.rpc('confirm', { identity: a, code: challenge.code });
  assert.equal(replay.ok, true, 'stored challenge digest/key and committed result must survive eviction');
  assert.equal(replay.userId, confirmed.userId);
});

test('unlinking an entry removes ownership and persisted legacy records cannot restore it', async (t) => {
  const f = await fixture(t);
  const a = await owner(f, 'alice');
  const b = await browser(f, 'revoked-target');
  await bind(f, a, b.principal);
  const removed = await f.rpc('unlink', { identity: a, id: b.principal.id });
  assert.equal(removed.ok, true);
  await f.restart();

  const legacy = await f.rpc('importOwner', { identity: b.principal, handle: 'alice' });
  assert.equal(legacy.ok, false, 'a tombstone must prevent stale KV from reauthorizing an entry');
  const lookup = await f.rpc('ownerByContact', { contact: b.principal.contact });
  assert.equal(lookup.known, true);
  assert.equal(lookup.handle, null);
  const session = await f.rpc('session', { token: b.token });
  assert.equal(session.principal.handle, null);
});

test('HTTP session uses a private host Cookie and never accepts a client-selected contact', async (t) => {
  const f = await fixture(t);
  const existing = await owner(f, 'alice');
  const unauthenticated = await f.http('/identity/session');
  assert.equal(unauthenticated.status, 401);
  const response = await f.http('/identity/session', {
    method: 'POST', body: { contact: existing.contact, handle: 'alice' },
  });
  assert.equal(response.status, 200);
  const setCookie = response.headers.get('set-cookie');
  assert.match(setCookie, /^__Host-andbot_session=/);
  assert.match(setCookie, /;\s*HttpOnly/i);
  assert.match(setCookie, /;\s*Secure/i);
  assert.match(setCookie, /;\s*SameSite=Lax/i);
  assert.match(setCookie, /;\s*Path=\//i);
  assert.doesNotMatch(setCookie, /;\s*Domain=/i);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const cookie = setCookie.split(';', 1)[0];
  const principalResponse = await f.http('/__test/principal', { cookie });
  const { principal } = await principalResponse.json();
  assert.ok(principal);
  assert.equal(principal.handle, null);
  assert.notEqual(principal.contact, existing.contact);
  const repeated = await f.http('/identity/session', { method: 'POST', cookie, body: {} });
  assert.equal(repeated.status, 200);
  const session = await repeated.json();
  assert.equal(session.principal.id, principal.id, 'same cookie should reuse the existing browser identity');
});

test('HTTP binding rejects hostile origins and missing request guards without granting ownership', async (t) => {
  const f = await fixture(t);
  const created = await f.http('/identity/session', { method: 'POST', body: {} });
  assert.equal(created.status, 200);
  const cookie = created.headers.get('set-cookie').split(';', 1)[0];
  const hostile = await f.http('/identity/begin', {
    method: 'POST', cookie, body: {}, headers: { origin: 'https://attacker.and.bot' },
  });
  assert.equal(hostile.status, 403);
  const noGuard = await f.http('/identity/begin', {
    method: 'POST', cookie, body: {}, headers: { 'x-andbot-request': '' },
  });
  assert.equal(noGuard.status, 403);
  const sessionResponse = await f.http('/identity/session', { cookie });
  const session = await sessionResponse.json();
  assert.equal(session.principal.handle, null);
});

test('HTTP legacy restore requires a verified internal proof and then reuses the existing bot', async (t) => {
  const f = await fixture(t);
  const created = await f.http('/identity/session', { method: 'POST', body: {} });
  assert.equal(created.status, 200);
  const cookie = created.headers.get('set-cookie').split(';', 1)[0];
  const invalid = await f.http('/identity/restore', {
    method: 'POST', cookie, body: { draftId: proofId, token: 'c'.repeat(32) },
  });
  assert.ok(invalid.status >= 400);
  const valid = await f.http('/identity/restore', {
    method: 'POST', cookie, body: { draftId: proofId, token: proofToken },
  });
  assert.equal(valid.status, 200);
  const rotatedCookie = valid.headers.get('set-cookie').split(';', 1)[0];
  assert.notEqual(rotatedCookie, cookie, 'ownership changes rotate the browser credential');
  const oldSession = await f.http('/identity/session', { cookie });
  assert.equal(oldSession.status, 401, 'rotated credentials stop working immediately');
  const sessionResponse = await f.http('/identity/session', { cookie: rotatedCookie });
  const session = await sessionResponse.json();
  assert.equal(session.principal.handle, 'web-owner');
});

test('personal Web Chat onboarding marks only the signed-in contact for first-browser verification', async (t) => {
  const f = await fixture(t, { bindings: { INTERCONTEXT_NETWORK: 'off' } });
  const session = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = session.headers.get('set-cookie').split(';', 1)[0];
  const { contact } = (await session.json()).principal;
  const thread = (op, ...args) => f.thread(`${contact}|enam`, op, ...args);
  const chat = { contact, zh: false, S: { ch: 'web', node: null, net: 'Fixture' } };
  const setup = () => thread('hSetup', 'setup_add', { links: ['https://fixture.example/about'] }, chat);

  const settings = await f.http('/__test/relay/settings', { method: 'POST', cookie, body: { webEnrollment: true, contact: 'web-sabcdef123456' } });
  assert.equal(settings.status, 200);
  const settingsRequest = f.joinRequests.find(({ path }) => path === '/join/api/im/review');
  assert.equal(settingsRequest.body.contact, contact);
  assert.equal(settingsRequest.body.webEnrollment, undefined);

  await setup();
  const enrollment = f.joinRequests.find(({ path }) => path === '/join/api/im/text');
  assert.equal(enrollment.body.contact, contact);
  assert.equal(enrollment.body.node, null);
  assert.equal(enrollment.body.webEnrollment, true);
});

test('production chat derives contact from the Cookie and rejects an arbitrary caller-selected identity', async (t) => {
  const f = await fixture(t);
  const spoofedContact = 'web-fvictim12345';
  const noCookie = await f.http('/__test/relay/chat', {
    method: 'POST', body: { text: 'hello', contact: spoofedContact },
  });
  assert.equal(noCookie.status, 401, 'legacy client-selected contact is not proof of ownership');
  const created = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = created.headers.get('set-cookie').split(';', 1)[0];
  const session = await created.json();
  const response = await f.http('/__test/relay/chat', {
    method: 'POST', cookie, body: { text: 'hello', contact: spoofedContact },
  });
  assert.equal(response.status, 200);
  const turn = await response.json();
  const echo = JSON.parse(turn.reply);
  assert.equal(echo.contact, session.principal.contact);
  assert.notEqual(echo.contact, spoofedContact);
});

test('legacy bridge chat stays anonymous without a Cookie and cannot borrow a supplied owner contact', async (t) => {
  const f = await fixture(t);
  const source = await owner(f, 'alice');
  const body = { text: 'hello from the legacy bridge', contact: source.contact };
  const response = await f.http('/__test/relay/chat', {
    method: 'POST', body,
    headers: { origin: '', 'x-andbot-request': '', 'x-bridge-key': 'runtime-bridge-credential' },
  });
  assert.equal(response.status, 200);
  const derived = JSON.parse((await response.json()).reply).contact;
  assert.match(derived, /^web-b[a-f0-9]{14}$/);
  assert.notEqual(derived, source.contact);
  const stale = await f.rpc('importOwner', {
    identity: { ...identity('bridge-shadow'), contact: derived }, handle: 'alice',
  });
  assert.equal(stale.ok, true);
  await f.putKV(`owner:${derived}`, 'alice');
  const ownership = await f.http(`/__test/owner?${new URLSearchParams({ contact: derived })}`);
  assert.equal(ownership.status, 200);
  assert.equal((await ownership.json()).handle, null, 'bridge contacts remain anonymous even with residual owner records');
  const invalid = await f.http('/__test/relay/chat', {
    method: 'POST', body,
    headers: { origin: '', 'x-andbot-request': '', 'x-bridge-key': 'wrong-bridge-key' },
  });
  assert.ok([401, 403].includes(invalid.status));
});

test('bridge binding commands are directed to the binding page without a model turn', async (t) => {
  const f = await fixture(t);
  for (const text of ['绑定已有 bot', '绑定入口：BABCDEFGHJK', '确认绑定BABCDEFGHJK', '我的绑定码是 BABCDEFGHJK，请处理']) {
    const response = await f.http('/__test/relay/chat', {
      method: 'POST', body: { contact: 'web-bridge12345', text },
      headers: { origin: '', 'x-andbot-request': '', 'x-bridge-key': 'runtime-bridge-credential' },
    });
    assert.equal(response.status, 200);
    assert.match((await response.json()).reply, /\/bind\//);
  }
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.turns, 0);
  assert.equal(probes.queued, 0);
});

function feishuMessage(chatType, text) {
  return {
    header: {
      event_type: 'im.message.receive_v1', event_id: crypto.randomUUID(),
      token: 'runtime-feishu-verification', app_id: 'runtime-feishu-app', tenant_key: 'runtime-tenant',
    },
    event: {
      sender: { sender_type: 'user', sender_id: { open_id: 'runtime-feishu-user' } },
      message: {
        chat_id: `runtime-${chatType}-chat`, chat_type: chatType,
        message_id: crypto.randomUUID(), message_type: 'text', content: JSON.stringify({ text }),
      },
    },
  };
}

test('Feishu retries of a delivered callback leave exactly one queued message and one reaction', async (t) => {
  const f = await fixture(t);
  const body = feishuMessage('p2p', 'synthetic callback');
  for (let i = 0; i < 2; i++) {
    const response = await f.http('/__test/relay/feishu', { method: 'POST', body });
    assert.equal(response.status, 200);
  }
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 1);
  const messageId = body.event.message.message_id;
  assert.equal(f.outgoing.filter(({ url }) => new URL(url).pathname === `/open-apis/im/v1/messages/${messageId}/reactions`).length, 1);
});

test('production Feishu group messages cannot create binding codes or enter the model queue', async (t) => {
  const f = await fixture(t);
  const response = await f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('group', '绑定已有 bot'),
  });
  assert.equal(response.status, 200);
  assert.equal(f.outgoing.some(({ body }) => /B[A-HJ-NP-Z2-9]{10}/.test(body)), false, 'never send binding credentials into a group');
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queued, 0, 'binding commands must not reach the ordinary chat queue');
});

test('production Feishu private binding replies with a code before ordinary queue/model routing', async (t) => {
  const f = await fixture(t);
  const response = await f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('p2p', '绑定已有 bot'),
  });
  assert.equal(response.status, 200);
  assert.equal(f.outgoing.some(({ body }) => /B[A-HJ-NP-Z2-9]{10}/.test(body)), true);
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queued, 0);
});

test('production Loop binding requires webhook authentication and bypasses ordinary queue/model routing', async (t) => {
  const f = await fixture(t);
  const event = {
    event: 'message_inbound', contact: '+8613800000002',
    channel: 'whatsapp', text: '绑定已有 bot', webhook_id: crypto.randomUUID(),
  };
  const unauthorized = await f.http('/__test/relay/loop', { method: 'POST', body: event });
  assert.equal(unauthorized.status, 401);
  assert.equal(f.outgoing.length, 0);
  const response = await f.http('/__test/relay/loop', {
    method: 'POST', headers: { 'x-bridge-secret': 'runtime-loop-verification' }, body: event,
  });
  assert.equal(response.status, 200);
  assert.equal(f.outgoing.some(({ body }) => /B[A-HJ-NP-Z2-9]{10}/.test(body)), true);
  const delivered = f.outgoing.find(({ url }) => new URL(url).hostname === 'a.loopmessage.com');
  assert.equal(JSON.parse(delivered.body).channel, 'whatsapp', 'binding replies explicitly use the incoming transport');
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queued, 0);
});

test('Loop chats explain how to reuse an existing bot and still allow a new setup', async (t) => {
  const zh = '我已經在網頁建了 bot，想留著原資料，手機上要怎麼繼續用？';
  const en = 'Can I bring the assistant I set up on the web into this chat?';
  const create = 'I want to set up a new bot.';
  const mixed = 'How can I use my web bot here, and what happens to my data after the event?';
  const modelTurns = [];
  const f = await fixture(t, {
    bindings: {
      HARNESS: 'on', CTX_JUDGE: 'off', JEV_TOPIC: 'off', JEV_SERVICE: 'off',
      OPENROUTER_API_KEY: 'fixture', TEXT_MODEL: 'fixture-model', ROUTER_MODEL: 'fixture-router',
    },
    modelAnswer(messages) {
      const turn = messages.find((message) => message.content.startsWith('STATE:'));
      if (!turn) return '{}';
      modelTurns.push(turn.content);
      const result = messages.at(-1).content;
      if (result.startsWith('TOOL RESULTS')) {
        if (result.includes('"tool":"about_service","result"')) return JSON.stringify({ say: 'Here is the event’s data policy.' });
        if (result.includes('"tool":"setup_start","result":"not run:')) return JSON.stringify({ say: '' });
      }
      const setup = { tool: 'setup_start', args: {} };
      const help = { tool: 'binding_help', args: {} };
      const offered = messages[0].content.includes('- binding_help {}');
      const calls = offered && turn.content.endsWith(mixed) ? [setup, help, { tool: 'about_service', args: {} }]
        : offered && (turn.content.endsWith(zh) || turn.content.endsWith(en)) ? [help] : [setup];
      return JSON.stringify({ lang: turn.content.endsWith(zh) ? 'zh-Hant' : 'en', calls });
    },
  });

  async function inbound(channel, contact, message, expected) {
    const start = f.outgoing.length;
    const response = await f.http('/__test/relay/loop', {
      method: 'POST',
      headers: { 'x-bridge-secret': 'runtime-loop-verification', 'x-test-real-contact': '1' },
      body: { event: 'message_inbound', webhook_id: crypto.randomUUID(), contact, channel, text: message },
    });
    assert.equal(response.status, 200, await response.text());
    const replies = () => f.outgoing.slice(start)
      .filter(({ url }) => new URL(url).hostname === 'a.loopmessage.com' && new URL(url).pathname.endsWith('/send/'))
      .map(({ body }) => JSON.parse(body)).filter((reply) => reply.contact === contact);
    const deadline = Date.now() + 4000;
    while (!replies().some(({ text }) => expected.test(text)) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const result = replies();
    assert.ok(result.some(({ text }) => expected.test(text)), JSON.stringify(result));
    return result;
  }

  for (const [channel, number, message, expected] of [
    ['imessage', '+12025550171', zh, /「\/bind」.*原入口.*確認/],
    ['whatsapp', '+12025550172', en, /Send “bind existing bot”.*original.*confirm/i],
  ]) {
    const replies = await inbound(channel, number, message, expected);
    assert.ok(replies.some(({ text }) => /預填消息|prefilled message/.test(text)));
    assert.ok(replies.every(({ text }) => !/\bB[A-HJ-NP-Z2-9]{10}\b/.test(text)));
    const contact = await f.getKV(`loop:${channel}:${number}`);
    const state = await f.thread(contact + '|enam', 'hState', contact, {}, [], null, null);
    assert.ok(state.lines.some((line) => line.startsWith('Setup of their own agent: not started')));
    await inbound(channel, number, 'binding status', /尚未绑定 bot/);
  }

  const mixedNumber = '+12025550174';
  const mixedReplies = await inbound('whatsapp', mixedNumber, mixed, /Here is the event’s data policy/);
  assert.ok(mixedReplies.some(({ text }) => /Send “bind existing bot”/i.test(text)));
  const mixedContact = await f.getKV('loop:whatsapp:' + mixedNumber);
  const mixedState = await f.thread(mixedContact + '|enam', 'hState', mixedContact, {}, [], null, null);
  assert.ok(mixedState.lines.some((line) => line.startsWith('Setup of their own agent: not started')));
  await inbound('whatsapp', mixedNumber, 'binding status', /尚未绑定 bot/);
  assert.deepEqual(f.joinRequests, []);
  await inbound('imessage', '+12025550171', '/bind', /绑定码：B[A-HJ-NP-Z2-9]{10}/);

  const number = '+12025550173';
  await inbound('whatsapp', number, create, /what.*|send.*|tell.*/i);
  const contact = await f.getKV('loop:whatsapp:' + number);
  const state = await f.thread(contact + '|enam', 'hState', contact, {}, [], null, null);
  assert.ok(state.lines.some((line) => line.startsWith('Setup of their own agent: started')));
  assert.ok(modelTurns.some((turn) => turn.includes(create)));
});

for (const [channel, recipient] of [['imessage', '+12025550161'], ['whatsapp', '+12025550162']]) {
  test(`a ${channel} follow-up keeps the requested event without enrolling a visitor`, async (t) => {
    const f = await fixture(t);
    const asked = 'neurips-2026', fallback = 'aie-shanghai-2026';
    async function inbound(text, parameters) {
      const response = await f.http('/__test/relay/loop', {
        method: 'POST', headers: { 'x-bridge-secret': 'runtime-loop-verification', 'x-test-real-contact': '1' },
        body: { event: 'message_inbound', webhook_id: crypto.randomUUID(), contact: recipient, channel, text, parameters },
      });
      assert.equal(response.status, 200);
    }
    await inbound("I'm in!", { node: asked, lang: 'en' });
    const contact = await f.getKV(`loop:${channel}:${recipient}`);
    assert.ok(contact);
    const thread = threadRpc(f, contact + '|enam');
    async function check(event, memberships) {
      assert.deepEqual(await thread('nodesOf'), memberships);
      const state = await thread('hState', contact, {}, [], '', null);
      assert.equal(state.node, event);
      return state.lines.find(line => line.startsWith('Event: '));
    }
    assert.match(await check(asked, []), /NeurIPS/);
    await f.restart();
    await inbound('Which conference is this chat for?');
    assert.match(await check(asked, []), /NeurIPS/);
    await inbound('Hello', { node: fallback });
    assert.match(await check(fallback, [fallback]), /Shanghai/);
    await inbound('One more question');
    assert.match(await check(fallback, [fallback]), /Shanghai/);
  });
}

test('a Loop opt-in uses a channel assignment only when it is for the requested event', async (t) => {
  const f = await fixture(t);
  const requested = 'neurips-2026';
  async function enter(recipient, configured, expectedNodes) {
    await f.putKV('imcfg:imessage', JSON.stringify({ node: configured }));
    const response = await f.http('/__test/relay/loop', {
      method: 'POST', headers: { 'x-bridge-secret': 'runtime-loop-verification', 'x-test-real-contact': '1' },
      body: { event: 'message_inbound', webhook_id: crypto.randomUUID(), contact: recipient,
        channel: 'imessage', text: "I'm in!", parameters: { node: requested } },
    });
    assert.equal(response.status, 200);
    const contact = await f.getKV('loop:imessage:' + recipient);
    assert.ok(contact);
    const thread = threadRpc(f, contact + '|enam');
    assert.deepEqual(await thread('nodesOf'), expectedNodes);
    assert.equal((await thread('hState', contact, {}, [], '', null)).node, requested);
  }
  await enter('+12025550163', 'aie-shanghai-2026', []);
  await enter('+12025550164', requested, [requested]);
});

test('two concurrent first messages from the same trusted IM identity retain one resolvable contact', async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all(['first message', 'second message'].map((text) => f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('p2p', text),
  })));
  assert.ok(responses.every((response) => response.status === 200));
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 2);
  const [first, second] = probes.queueEntries;
  const contact = first.args[0];
  assert.equal(second.args[0], contact, 'simultaneous first contact creation cannot produce two identities');
  assert.equal(first.id, second.id, 'both messages belong to the same contact thread');
  const resolved = await f.rpc('ownerByContact', { contact });
  assert.equal(resolved.known, true, 'the queued contact must remain present in the authoritative registry');
  const status = await f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('p2p', '绑定状态'),
  });
  assert.equal(status.status, 200);
  const reply = f.outgoing.filter(({ url }) => new URL(url).pathname === '/open-apis/im/v1/messages').at(-1);
  assert.match(JSON.parse(JSON.parse(reply.body).content).text, /尚未绑定/);
});

test('existing IM contacts keep their conversation thread when KV is missing or stale', async (t) => {
  const f = await fixture(t);
  const key = 'feishu:runtime-feishu-user';
  const contact = 'web-flegacy12345';
  await f.putKV(key, contact);
  for (const phase of ['legacy contact', 'missing KV', 'stale KV']) {
    if (phase === 'missing KV') await f.deleteKV(key);
    if (phase === 'stale KV') await f.putKV(key, 'web-fstale12345');
    const response = await f.http('/__test/relay/feishu', {
      method: 'POST', body: feishuMessage('p2p', phase),
    });
    assert.equal(response.status, 200);
  }
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 3);
  for (const entry of probes.queueEntries) {
    assert.equal(entry.args[0], contact);
    assert.equal(entry.id, `${contact}|enam`);
  }
  assert.equal(await f.getKV(key), contact, 'the authoritative identity repairs the compatibility index');
  assert.equal((await f.rpc('ownerByContact', { contact })).known, true);
});

test('a Feishu document received before ordinary text uses the same personal contact', async (t) => {
  const f = await fixture(t);
  const document = await f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('p2p', 'https://runtime.feishu.cn/docx/RuntimeDocToken123'),
  });
  assert.equal(document.status, 200);
  const material = f.joinRequests.find(({ path }) => path === '/join/api/im/text');
  assert.ok(material, 'the document was handed to the personal draft service');
  assert.match(material.body.text, /Runtime personal material/);
  const text = await f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('p2p', 'this is additional material about me'),
  });
  assert.equal(text.status, 200);
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 1);
  assert.equal(probes.queueEntries[0].args[0], material.body.contact);
  assert.equal(probes.queueEntries[0].id, `${material.body.contact}|enam`);
  assert.equal((await f.rpc('ownerByContact', { contact: material.body.contact })).known, true);
});

test('an authoritative identity-resolution rejection stops ordinary IM messages before queue routing', async (t) => {
  const f = await fixture(t);
  const response = await f.http('/__test/relay/feishu', {
    method: 'POST', body: feishuMessage('p2p', 'hello from an identity that conflicts'),
    headers: { 'x-test-reject-resolve': '1' },
  });
  assert.equal(response.status, 200);
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 0, 'rejected identities must not fall back to the old contact path');
  const reply = f.outgoing.find(({ url }) => new URL(url).pathname === '/open-apis/im/v1/messages');
  assert.ok(reply, 'the user receives a retryable identity error');
  assert.match(JSON.parse(JSON.parse(reply.body).content).text, /身份.*无法验证/);
});

test('ordinary Loop messages retain attachments, reply thread, sender and incoming transport', async (t) => {
  const f = await fixture(t);
  const response = await f.http('/__test/relay/loop', {
    method: 'POST', headers: { 'x-bridge-secret': 'runtime-loop-verification' },
    body: {
      event: 'message_inbound', contact: '+8613800000002', channel: 'whatsapp',
      text: 'please read the attached material', webhook_id: crypto.randomUUID(),
      sender: 'runtime-owned-sender', thread: { initial_message_id: 'runtime-original-thread' },
      attachments: ['https://example.invalid/a.pdf', { url: 'https://example.invalid/b.txt' }, { url: 'javascript:bad' }],
    },
  });
  assert.equal(response.status, 200);
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 1);
  const [, text, threadRef, attachments, sender, channel, im] = probes.queueEntries[0].args;
  assert.equal(text, 'please read the attached material');
  assert.equal(threadRef, 'runtime-original-thread');
  assert.deepEqual(attachments, ['https://example.invalid/a.pdf', 'https://example.invalid/b.txt']);
  assert.equal(sender, 'runtime-owned-sender');
  assert.equal(channel, 'whatsapp');
  assert.equal(im.channel, 'whatsapp');
});

test('Loop recognizes compact Chinese binding commands and excludes any full code from queues and diagnostics', async (t) => {
  const f = await fixture(t);
  const contact = '+8613800000002';
  await f.putKV(`owner-exact:${contact}`, 'alice');
  const browserTarget = await browser(f, 'compact-target');
  const challenge = await f.rpc('begin', { identity: browserTarget.principal, rateKey: 'compact-command' });
  assert.equal(challenge.ok, true);
  for (const text of [`绑定入口：${challenge.code}`, `确认绑定${challenge.code}`, `我的绑定码是 ${challenge.code}，请处理`]) {
    const response = await f.http('/__test/relay/loop', {
      method: 'POST', headers: { 'x-bridge-secret': 'runtime-loop-verification' },
      body: { event: 'message_inbound', contact, channel: 'whatsapp', text, webhook_id: crypto.randomUUID() },
    });
    assert.equal(response.status, 200);
  }
  const current = await f.rpc('session', { token: browserTarget.token });
  assert.equal(current.principal.handle, 'alice', 'Chinese colon/compact confirmation complete the explicit two-step authorization');
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queued, 0);
  assert.equal(await f.getKV('loop:recent'), null, 'code-bearing messages are intercepted before recent-message diagnostics');
});

test('a legacy Web proof cannot bootstrap a new session after its first binding is unlinked', async (t) => {
  const f = await fixture(t);
  const created = await f.http('/identity/session', { method: 'POST', body: {} });
  const cookie = created.headers.get('set-cookie').split(';', 1)[0];
  const restored = await f.http('/identity/restore', {
    method: 'POST', cookie, body: { draftId: proofId, token: proofToken },
  });
  assert.equal(restored.status, 200);
  const first = await restored.json();
  const anotherOwner = await owner(f, 'alice', 'web-owner');
  const unlinked = await f.rpc('unlink', { identity: anotherOwner, id: first.principal.id });
  assert.equal(unlinked.ok, true);
  await f.restart();

  const newBrowser = await f.http('/identity/session', { method: 'POST', body: {} });
  const newCookie = newBrowser.headers.get('set-cookie').split(';', 1)[0];
  const replay = await f.http('/identity/restore', {
    method: 'POST', cookie: newCookie, body: { draftId: proofId, token: proofToken },
  });
  assert.ok(replay.status >= 400, 'the same historical draft proof must not silently bypass revocation');
  assert.equal((await replay.json()).error, 'proof_used');
  const session = await (await f.http('/identity/session', { cookie: newCookie })).json();
  assert.equal(session.principal.handle, null);
});

function wxkfCallback(cleartext = '<xml><Event><![CDATA[kf_msg_or_event]]></Event><OpenKfId><![CDATA[runtime-kf]]></OpenKfId><Token><![CDATA[runtime-sync-token]]></Token></xml>') {
  const message = Buffer.from(cleartext);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(message.length);
  const plain = Buffer.concat([randomBytes(16), length, message, Buffer.from('runtime-corp')]);
  const padding = 32 - (plain.length % 32);
  const padded = Buffer.concat([plain, Buffer.alloc(padding, padding)]);
  const cipher = createCipheriv('aes-256-cbc', wxkfKey, wxkfKey.subarray(0, 16));
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = 'runtime-wxkf-nonce';
  const signature = createHash('sha1').update(['runtime-wxkf-verification', timestamp, nonce, encrypted].sort().join('')).digest('hex');
  const params = new URLSearchParams({ timestamp, nonce, msg_signature: signature });
  return {
    path: `/__test/relay/wxkf?${params}`,
    echoPath: `/__test/relay/wxkf?${params}&echostr=${encodeURIComponent(encrypted)}`,
    body: `<xml><Encrypt><![CDATA[${encrypted}]]></Encrypt></xml>`,
  };
}

test('production WeChat customer-service callback verifies, pulls and replies with a binding code before model routing', async (t) => {
  const f = await fixture(t);
  const echo = await f.http(wxkfCallback('synthetic-echo').echoPath);
  assert.equal(echo.status, 200);
  assert.equal(await echo.text(), 'synthetic-echo');
  const callback = wxkfCallback();
  const invalid = await f.http(callback.path.replace(/msg_signature=[^&]+/, 'msg_signature=bad'), {
    method: 'POST', raw: true, body: callback.body, headers: { 'content-type': 'application/xml' },
  });
  assert.equal(invalid.status, 401);
  assert.equal(f.outgoing.length, 0, 'unverified callbacks cannot pull or send messages');
  const valid = await f.http(callback.path, {
    method: 'POST', raw: true, body: callback.body, headers: { 'content-type': 'application/xml' },
  });
  assert.equal(valid.status, 200);
  assert.ok(f.outgoing.some(({ url }) => new URL(url).pathname === '/cgi-bin/kf/sync_msg'));
  const reply = f.outgoing.find(({ url }) => new URL(url).pathname === '/cgi-bin/kf/send_msg');
  assert.ok(reply);
  assert.match(JSON.parse(reply.body).text.content, /B[A-HJ-NP-Z2-9]{10}/);
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queued, 0);
});

test('WeChat pages pair words with the next link, release saved replies on a tap, and skip replayed messages', async (t) => {
  const f = await fixture(t);
  const now = Math.floor(Date.now() / 1000);
  const base = { origin: 3, send_time: now, open_kfid: 'runtime-kf', external_userid: 'runtime-wx-user' };
  const linked = { ...base, msgid: 'fixture-link', msgtype: 'link', link: { title: 'Fixture', url: 'https://fixture.example/profile' } };
  f.setWxkfPage('', { errcode: 0, has_more: 1, next_cursor: 'page-two', msg_list: [
    { ...base, msgid: 'fixture-stale', send_time: now - 200, msgtype: 'text', text: { content: 'Old message' } },
    { ...base, msgid: 'fixture-caption', msgtype: 'text', text: { content: 'My profile' } }, linked,
  ] });
  f.setWxkfPage('page-two', { errcode: 0, has_more: 0, next_cursor: 'end', msg_list: [
    linked, { ...base, msgid: 'fixture-continue', msgtype: 'text', text: { menu_id: 'm|cont', content: '继续在线' } },
  ] });
  f.setWxkfPage('end', { errcode: 0, has_more: 0, next_cursor: 'end', msg_list: [linked] });
  await f.putKV('wxkf:pend:runtime-wx-user', JSON.stringify([
    { msgtype: 'text', body: { content: 'First saved reply' }, at: (now - 10) * 1000 },
    { msgtype: 'text', body: { content: 'Second saved reply' }, at: (now - 8) * 1000 },
  ]));
  const callback = wxkfCallback();
  const post = () => f.http(callback.path, { method: 'POST', raw: true, body: callback.body,
    headers: { 'content-type': 'application/xml' } });
  for (let i = 0; i < 2; i++) {
    const response = await post();
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'success');
  }
  const calls = (operation) => f.outgoing.filter(({ url }) => new URL(url).pathname === '/cgi-bin/kf/' + operation).map(({ body }) => JSON.parse(body));
  assert.deepEqual(calls('sync_msg').map((body) => body.cursor), ['', 'page-two', 'end']);
  assert.deepEqual(calls('send_msg').map((body) => body.text.content), ['First saved reply', 'Second saved reply']);
  assert.equal(await f.getKV('wxkf:cursor:runtime-kf'), 'end');
  assert.equal(await f.getKV('wxkf:pend:runtime-wx-user'), null);
  const { queueEntries } = await (await f.http('/__test/probes')).json();
  assert.equal(queueEntries.length, 1);
  assert.deepEqual(queueEntries[0].args[6].share, {
    url: linked.link.url, title: 'Fixture', desc: '', words: 'My profile',
  });
});

test('WeChat QR entry and its next text preserve the same contact and event thread', async (t) => {
  const f = await fixture(t);
  await f.putKV('code:RUNTIME26', JSON.stringify({ node: 'runtime-event' }));
  f.setWxkfMessages([{
    msgid: 'runtime-wxkf-enter', origin: 4, send_time: Math.floor(Date.now() / 1000),
    open_kfid: 'runtime-kf', external_userid: 'runtime-wx-user', msgtype: 'event',
    event: { event_type: 'enter_session', scene_param: 'RUNTIME26' },
  }]);
  const entered = wxkfCallback();
  const qr = await f.http(entered.path, {
    method: 'POST', raw: true, body: entered.body, headers: { 'content-type': 'application/xml' },
  });
  assert.equal(qr.status, 200);
  const afterEntry = await (await f.http('/__test/probes')).json();
  const joined = afterEntry.joins.find(({ node }) => node === 'runtime-event');
  assert.ok(joined, 'the scene code joins the QR visitor to its event');

  f.setWxkfMessages([{
    msgid: 'runtime-wxkf-next-text', origin: 3, send_time: Math.floor(Date.now() / 1000),
    open_kfid: 'runtime-kf', external_userid: 'runtime-wx-user', msgtype: 'text',
    text: { content: 'hello after entering from the QR code' },
  }]);
  const sent = wxkfCallback();
  const text = await f.http(sent.path, {
    method: 'POST', raw: true, body: sent.body, headers: { 'content-type': 'application/xml' },
  });
  assert.equal(text.status, 200);
  const probes = await (await f.http('/__test/probes')).json();
  assert.equal(probes.queueEntries.length, 1);
  assert.equal(probes.queueEntries[0].id, joined.id, 'event membership and chat messages must use the same DO thread');
  assert.equal(probes.queueEntries[0].args[0], joined.id.replace(/\|enam$/, ''));
});

function threadRpc(f, name) {
  return async (op, ...args) => {
    const response = await f.http('/__test/thread', { method: 'POST', body: { name, op, args } });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  };
}

function roomHttp(f, path = '', { method = 'GET', body, key = 'runtime-operations-key' } = {}) {
  return f.http('/__test/relay/admin/eroom' + path, {
    method, body, headers: { 'x-test-real-contact': '1', 'x-relay-key': key },
  });
}

test('event-room HTTP keeps all operations behind admin auth and preserves method and switch handling', async (t) => {
  const f = await fixture(t);
  for (const [method, path] of [
    ['GET', ''], ['POST', '/arrive/member'], ['POST', '/update/member'], ['POST', '/chatpass'],
    ['POST', '/ownerpass'], ['GET', '/ownerpass'], ['POST', '/drop'], ['POST', '/selfpairs'], ['GET', '/selfpairs'],
  ]) {
    const denied = await roomHttp(f, path, { method, key: '' });
    assert.equal(denied.status, 401, path);
    assert.deepEqual(await denied.json(), { error: 'unauthorized' });
  }
  for (const [method, path] of [['GET', '/missing'], ['GET', '/arrive/member'], ['DELETE', '/ownerpass'], ['POST', '/drop/']]) {
    const missing = await roomHttp(f, path, { method });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'not found' });
  }
  for (const path of ['/arrive/member', '/ownerpass', '/chatpass']) {
    assert.deepEqual(await (await roomHttp(f, path, { method: 'POST' })).json(), { off: true });
  }
  assert.deepEqual(await (await roomHttp(f)).json(), { on: false, queue: [], log: [] });
  const bad = await roomHttp(f, '/drop', { method: 'POST', body: { handle: '?' } });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'bad_handle' });
});

test('event-room HTTP keeps updates scoped, previews chat drafts and reports queued owner passes', async (t) => {
  const node = 'fixture-room', member = { handle: 'member', blurb: 'Works on tools' };
  const view = { draft: 'aaaabbbb', name: 'Reader', current_role: 'Systems developer', node };
  const f = await fixture(t, {
    bindings: { EVENT_ROOM: 'on', MATCH_CRON: node, IM_NODE: node },
    roomViews: { 'web-reader': view, 'web-copy': view, 'web-elsewhere': { ...view, node: 'other-room' } },
  });
  const post = async (path, body) => {
    const response = await roomHttp(f, path, { method: 'POST', body });
    assert.equal(response.status, 200, path);
    return response.json();
  };
  for (const [key, value] of Object.entries({
    nodes: [node], [`node:${node}:members`]: [{ handle: 'member', status: 'claimed' }], 'dir:full': [member],
  })) await f.putKV(key, JSON.stringify(value));
  for (const contact of ['web-reader', 'web-copy', 'web-elsewhere']) await f.putKV('imdraft:' + contact, 'aaaabbbb');
  const room = threadRpc(f, '_eroom');
  await room('stPut', {
    'erfp:member': roomFp({}, member, []),
    'erown:past': { id: 'past', active: ['member'], order: ['member', 'reader'], w: 190 },
  });
  assert.deepEqual(await post('/update/MEMBER?node=other-room&force=1'), { off: true });
  assert.deepEqual(await post('/update/MEMBER'), { skipped: 'nothing new' });
  const dry = await post('/chatpass?node=ignored', { dry: true });
  assert.equal(dry.node, node);
  assert.deepEqual(dry.chat, [{ key: 'c_aaaabbbb', name: 'Reader', line: 'Systems developer', messages: 0, wants: 0 }]);
  assert.deepEqual(dry.skipped, { 'another event': 1, 'same draft': 1 });
  assert.equal(dry.next, null);
  assert.deepEqual((await (await roomHttp(f)).json()).queue, []);
  assert.deepEqual(await post('/update/MEMBER?force=1'), { queued: 1 });
  const queued = await post('/chatpass', { node });
  assert.equal(queued.queued, 1);
  assert.deepEqual(queued.chat, dry.chat);
  const snapshot = await (await roomHttp(f)).json();
  assert.deepEqual(snapshot.queue.map((e) => [e.kind, e.node, e.h]), [['update', node, 'member'], ['update', node, 'c_aaaabbbb']]);
  const past = await (await roomHttp(f, '/ownerpass?id=past')).json();
  assert.deepEqual(past.talking_now, ['member']);
  assert.deepEqual(past.others, ['reader']);
  assert.equal(past.ctx.biggest_call_w, 190);
  const run = await post('/ownerpass?node=ignored', { node, only: ['member'], dry: true });
  const saved = await (await roomHttp(f, '/ownerpass?id=' + run.id)).json();
  assert.equal(saved.node, node);
  assert.equal(saved.dry, true);
  assert.deepEqual(saved.only, ['member']);
});

test('event-room HTTP previews a withdrawal before removing the selected event’s card', async (t) => {
  const f = await fixture(t);
  const match = threadRpc(f, '_match');
  const pair = { id: 'p1', members: ['member', 'reader'], node: 'first', status: { member: 'wait', reader: 'wait' } };
  const other = { ...pair, id: 'p2', node: 'second' };
  await match('stPut', { 'p:p1': pair, 'p:p2': other });
  const noDuplicates = await (await roomHttp(f, '/selfpairs?node=first')).json();
  assert.deepEqual(noDuplicates, { dry: true, node: 'first', found: [] });
  const drop = async (options) => (await roomHttp(f, '/drop', { method: 'POST', body: { handle: 'MEMBER', node: 'first', ...options } })).json();
  const preview = await drop({});
  assert.equal(preview.dry, true);
  assert.deepEqual(preview.found.map((card) => card.id), ['p1']);
  assert.deepEqual(await match('stGet', ['p:p1']), { 'p:p1': pair });
  const applied = await drop({ dry: false });
  assert.equal(applied.dry, false);
  const cards = await match('stGet', ['p:p1', 'p:p2']);
  assert.equal(cards['p:p1'].dropped.why, 'removed');
  assert.deepEqual(cards['p:p2'], other);
});

test('the event-room RPC recovers an interrupted turn on restart and keeps its delayed retry', async (t) => {
  const f = await fixture(t), invoke = threadRpc(f, '_eroom');
  const node = 'runtime-event';
  assert.deepEqual(await invoke('eroomPush', node, { kind: 'invalid' }), { error: 'bad event' });
  const accepted = await invoke('eroomPush', node, { kind: 'arrive', h: 'runtime-arrival' });
  assert.equal(accepted.queued, 1);
  const { queue: [event] } = await invoke('eroomGet');
  // A previous worker claimed this event and stopped before acknowledging it.
  // Keep the retry in the future so the test can inspect it before the next alarm.
  const delayed = { ...event, after: Date.now() + 600000 };
  await invoke('stPut', { erq: [], 'erfly:interrupted': { node, events: [delayed] } });
  await f.restart();
  await invoke('eroomTick');
  assert.deepEqual((await invoke('eroomGet')).queue, [{ ...delayed, tries: 1 }]);
  assert.deepEqual(await invoke('stGet', ['erfly:interrupted']), {});
  await invoke('eroomTick');
  assert.deepEqual((await invoke('eroomGet')).queue, [{ ...delayed, tries: 1 }]);
});

test('the authenticated /find route returns ranked people and their evidence and rejects an empty query', async (t) => {
  const f = await fixture(t, {
    bindings: { OPENROUTER_API_KEY: 'local-model-only' },
    modelAnswer: () => JSON.stringify({ intro: 'One person fits.', matches: [{ handle: 'guest', fit: 'strong', why: 'Builds systems.' }] }),
  });
  await f.putKV('dir:full', JSON.stringify([{ handle: 'guest', name: 'Guest Example', vec: [1], blurb: 'Builds systems.' }]));
  const post = (query) => f.http('/__test/relay/find', {
    method: 'POST', headers: { 'x-relay-key': 'runtime-operations-key', 'x-test-real-person': '1' }, body: { query },
  });
  assert.equal((await post(' ')).status, 400);
  const response = await post('systems');
  assert.equal(response.status, 200);
  const reply = await response.json();
  assert.deepEqual(reply.matches.map(({ name, handle }) => [handle, name]), [['guest', 'Guest Example']]);
  assert.equal(reply.outcome.items[0].id, 'guest');
  assert.deepEqual(reply.material[0].evidence, []);
  assert.match(reply.answer, /Guest Example/);
});

test('a conversation in a closed event searches only that event and its own directory layer', async (t) => {
  const f = await fixture(t);
  const aie = 'aie-shanghai-2026', neurips = 'neurips-2026';
  const rows = {
    nodes: [aie, neurips],
    [`node:${aie}`]: { scope: 'node', name: 'AIE' },
    [`node:${aie}:members`]: [{ handle: 'local' }],
    [`node:${aie}:layers`]: { local: { focus: 'AIE focus' } },
    [`node:${neurips}:members`]: [{ handle: 'visitor' }],
    dir: [{ handle: 'local', city: 'private to NeurIPS' }, { handle: 'visitor' }],
    policies: { visitor: { rules: [{ to: '*', open: 'all' }] } },
  };
  for (const [key, value] of Object.entries(rows)) await f.putKV(key, JSON.stringify(value));
  const contact = 'web-runtime-scope';
  const invoke = threadRpc(f, contact + '|enam');
  await invoke('joinNode', aie, 'runtime-test');
  const reach = await invoke('reachNow', contact);
  assert.equal(reach.gated, true);
  assert.deepEqual(reach.pool, []);
  assert.deepEqual(reach.findReach.pool.map((person) => person.handle), ['local']);
  assert.equal(reach.findReach.pool[0].city, undefined);
  assert.match(reach.findReach.pool[0].events, /AIE focus/);
});

test('a withdrawal between reading and accepting must not report a successful connection', async t => {
  const f = await fixture(t);
  const result = await threadRpc(f, 'stale-answer-fixture')('staleAnswerFixture');
  assert.equal(result.pair.state, 'closed');
  assert.equal(result.chat, null);
  assert.equal(result.error, null);
  assert.doesNotMatch(result.lines.join('\n'), /接通了|Connected with/);
  assert.match(result.lines.join('\n'), /处理过|过期/);
});

test('simultaneous accepts on one pair keep a single open state; withdrawal wins against later accepts', async t => {
  const f = await fixture(t), invoke = threadRpc(f, 'conn|fixture-a|fixture-b');
  await invoke('connKnock', 'fixture-a', 'fixture-b', 'fixture', {});
  const results = await Promise.all([invoke('connSet', 'fixture-b', 'accept'), invoke('connSet', 'fixture-b', 'accept')]);
  assert.equal(results.filter(x => !x.unchanged).length, 1);
  assert.equal((await invoke('connGet')).state, 'open');
  await invoke('connWipe');
  await invoke('connKnock', 'fixture-a', 'fixture-b', 'fixture', {});
  await invoke('connSet', 'fixture-a', 'withdraw');
  await f.restart();
  assert.equal((await invoke('connSet', 'fixture-b', 'accept')).unchanged, true);
  assert.equal((await invoke('connGet')).state, 'closed');
  await invoke('connWipe');
  await invoke('connKnock', 'fixture-a', 'fixture-b', 'expired fixture', {}, null, -1);
  assert.equal((await invoke('connSet', 'fixture-b', 'accept')).expired, true);
  await f.restart();
  assert.equal((await invoke('connGet')).state, 'knock');
});

test('the connection RPC retains requests, mutual acceptance and blocks across Worker restarts', async (t) => {
  const f = await fixture(t);
  const invoke = threadRpc(f, 'conn|alice|edward');
  assert.ok((await invoke('connKnock', 'alice', 'edward', 'Hello', { name: 'Alice' })).knocked);
  await f.restart();
  assert.equal((await invoke('connGet')).note, 'Hello');
  assert.ok((await invoke('connKnock', 'edward', 'alice', '', { name: 'Edward' })).mutual);
  assert.equal((await invoke('connGet')).state, 'open');
  assert.deepEqual((await invoke('connShared', 'alice', 'email')).shared.alice, ['email']);
  await invoke('connSet', 'edward', 'block');
  await f.restart();
  assert.deepEqual(await invoke('connKnock', 'alice', 'edward', 'Again', {}), { blocked: true });
  assert.equal(await invoke('connWipe'), true);
  assert.equal(await invoke('connGet'), null);
});

test('Loop event pushes find the Web contact thread and deliver to its original number and transport', async (t) => {
  const f = await fixture(t);
  const contact = 'web-levent12345';
  const number = '+8613800000002';
  const thread = `${contact}|enam`;
  const invoke = async (op, args) => {
    const response = await f.http('/__test/thread', { method: 'POST', body: { name: thread, op, args } });
    assert.equal(response.status, 200);
    return response.json();
  };
  await invoke('joinNode', ['runtime-event', 'runtime-test']);
  await invoke('talkRegister', [contact, 'whatsapp', { kind: 'loop', chat: number, channel: 'whatsapp' }]);
  await f.putKV('talk:runtime-talk', JSON.stringify({
    id: 'runtime-talk', node: 'runtime-event', title: 'Runtime event', speaker: 'Runtime speaker',
    start: new Date(Date.now() - 1000).toISOString(), end: new Date(Date.now() + 1800000).toISOString(),
    poll: { options: ['Yes', 'No'] },
  }));
  const pushed = await f.http('/__test/relay/admin/talk/runtime-talk/push', {
    method: 'POST', body: {}, headers: { 'x-relay-key': 'runtime-operations-key', 'x-test-real-contact': '1' },
  });
  assert.equal(pushed.status, 200);
  const result = await pushed.json();
  assert.equal(result.texted, 1);
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.errors, []);
  const delivered = f.outgoing.find(({ url }) => new URL(url).hostname === 'a.loopmessage.com');
  assert.ok(delivered);
  const body = JSON.parse(delivered.body);
  assert.equal(body.contact, number);
  assert.equal(body.channel, 'whatsapp');
  assert.match(body.text, /Runtime event/);
});

test('localhost gateway preserves the browser origin for relay sessions and authenticated chat', async (t) => {
  const f = await fixture(t);
  const base = 'http://localhost:8799';
  const created = await f.http('/__test/gateway/api/identity/session', { method: 'POST', base, body: {} });
  assert.equal(created.status, 200, 'the gateway must not replace localhost with the production relay origin');
  const cookie = created.headers.get('set-cookie').split(';', 1)[0];
  const session = await created.json();
  const current = await f.http('/__test/gateway/api/identity/session', { base, cookie });
  assert.equal(current.status, 200);
  assert.equal((await current.json()).principal.id, session.principal.id);
  const chat = await f.http('/__test/gateway/api/chat', {
    method: 'POST', base, cookie, body: { text: 'hello from localhost' },
  });
  assert.equal(chat.status, 200);
  assert.equal(JSON.parse((await chat.json()).reply).contact, session.principal.contact);
});

test('admin deletion retires bot ownership and prevents reuse of the deleted handle', async (t) => {
  const f = await fixture(t);
  const source = await owner(f, 'alice');
  const b = await browser(f, 'deleted-bot-target');
  await bind(f, source, b.principal);
  await f.putKV('owner:web-funknownlegacy', 'alice');
  const removed = await f.http('/__test/relay/admin/agent/alice', {
    method: 'DELETE', headers: { 'x-relay-key': 'runtime-operations-key' },
  });
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).removed, 'alice');
  const state = await f.rpc('handleStatus', { handle: 'alice' });
  assert.equal(state.retired, true);
  assert.equal((await f.rpc('session', { token: b.token })).principal.handle, null);
  const unknown = await f.http('/__test/owner?contact=web-funknownlegacy');
  assert.equal((await unknown.json()).handle, null, 'unknown legacy owner indexes cannot restore a retired bot');
  const reused = await f.http('/__test/relay/admin/agent/alice', {
    method: 'PUT', headers: { 'x-relay-key': 'runtime-operations-key' }, body: { name: 'New Alice', sources: [] },
  });
  assert.equal(reused.status, 409);
  assert.equal((await reused.json()).error, 'bot_retired');
  const probes = await (await f.http('/__test/probes')).json();
  assert.ok(probes.personOps.some(({ name, op }) => name === 'alice' && op === 'wipe'));
});

test('all supported IM command handlers bind through the same real registry and explicit confirmation', async (t) => {
  const f = await fixture(t);
  const source = await owner(f, 'alice');
  for (const provider of ['feishu', 'wecom', 'wxkf', 'imessage', 'whatsapp']) {
    await t.test(provider, async () => {
      const target = {
        id: `runtime:${provider}:new-user`, provider,
        contact: `web-${provider}runtime`, label: `${provider} new entry`,
      };
      const created = await f.http('/__test/im', { method: 'POST', body: { identity: target, text: '绑定已有 bot' } });
      const { reply } = await created.json();
      const code = reply.match(/B[A-HJ-NP-Z2-9]{10}/)?.[0];
      assert.ok(code, 'the new IM entry receives its short-lived binding code');
      const preview = await f.http('/__test/im', { method: 'POST', body: { identity: source, text: `绑定入口 ${code}` } });
      assert.match((await preview.json()).reply, /确认绑定/);
      const stillUnbound = await f.rpc('ownerByContact', { contact: target.contact });
      assert.equal(stillUnbound.handle, null);
      const confirmed = await f.http('/__test/im', { method: 'POST', body: { identity: source, text: `确认绑定 ${code}` } });
      assert.match((await confirmed.json()).reply, /已绑定到 @alice/);
      const binding = await f.rpc('ownerByContact', { contact: target.contact });
      assert.equal(binding.handle, 'alice');
    });
  }
});

test('PersonAgent contact seeds: an invitation\'s candidates wait for their owner and survive a restart', async t => {
  const f = await fixture(t, { bindings: { AGENT_VOUCH_KEY: 'runtime-vouch-key' } });
  const handle = 'seed-fixture';
  const call = (op, ...args) => f.person(handle, op, ...args);
  await call('ingest', { handle, name: 'Seed Fixture', sources: [{ id: 'S1', label: 'Home', url: 'https://example.invalid/home', text: 'Write to ann@lab.example about the project.' }] });
  // the seed route answers only for the handle a page of ours vouched for
  const seed = (h, key, items) => f.http(`/__test/relay/contact-seed/${h}`, { method: 'POST', body: { items }, headers: { 'x-agent-key': key, 'x-agent-handle': h, 'x-test-real-person': '1' } });
  const items = [
    { kind: 'email', value: 'Ann@Home.example', origin: 'invite', status: 'candidate', primary: true },
    { kind: 'phone', value: '+33 6 12 34 56 78', origin: 'cv', status: 'confirmed' },
    { kind: 'email', value: 'ann@lab.example', origin: 'crawl', status: 'rejected' },
    { kind: 'fax', value: '123' },
  ];
  assert.equal((await seed(handle, 'wrong-key', items)).status, 403);
  const other = await f.http(`/__test/relay/contact-seed/${handle}`, { method: 'POST', body: { items }, headers: { 'x-agent-key': 'runtime-vouch-key', 'x-agent-handle': 'someone-else', 'x-test-real-person': '1' } });
  assert.equal(other.status, 403);
  const ok = await seed(handle, 'runtime-vouch-key', items);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { added: 3, kept: 0, total: 3 });
  const home = 'contact:email:ann@home.example', phone = 'contact:phone:+33612345678', lab = 'contact:email:ann@lab.example';
  const byKey = async (op) => Object.fromEntries((await call(op)).map((c) => [c.key, c]));
  const mine = await byKey('contactItems');
  assert.ok(mine[lab].material, 'what their page spells out stays theirs, whatever the outside source said');
  assert.equal(mine[home].seed.status, 'candidate');
  assert.equal(mine[phone].seed.status, 'confirmed');
  // others are only ever given their material's contacts and the outside ones they confirmed
  assert.deepEqual(Object.keys(await byKey('contactsShared')).sort(), [lab, phone].sort());
  const modes = Object.fromEntries((await call('shareList')).items.filter((x) => x.kind === 'contact').map((x) => [x.key, x.mode]));
  assert.deepEqual(modes, { [lab]: 'ask', [home]: 'ask', [phone]: 'ask' }, 'every contact waits for its owner by default (11-29)');
  // their own answer; a later seed of the same contact keeps it
  assert.deepEqual(await call('contactConfirm', home, true), { key: home, status: 'confirmed' });
  assert.deepEqual(await (await seed(handle, 'runtime-vouch-key', [{ kind: 'email', value: 'ann@home.example', status: 'candidate' }])).json(), { added: 0, kept: 1, total: 3 });
  await f.restart();
  const after = await byKey('contactsShared');
  assert.equal(after[home].seed.status, 'confirmed');
  assert.ok(after[phone]);
});

test('an operator takes given contacts out again by status or key; their material\'s contacts keep their choices', async t => {
  const f = await fixture(t, { bindings: { AGENT_VOUCH_KEY: 'runtime-vouch-key' } });
  const handle = 'seed-drop-fixture';
  const call = (op, ...args) => f.person(handle, op, ...args);
  await call('ingest', { handle, name: 'Seed Drop', sources: [{ id: 'S1', label: 'Home', url: 'https://example.invalid/home', text: 'Write to ann@lab.example about the project.' }] });
  await call('seedContacts', [
    { kind: 'email', value: 'fake-one@test.example', origin: 'invite', status: 'candidate' },
    { kind: 'email', value: 'ann@lab.example', origin: 'crawl', status: 'candidate' },
    { kind: 'email', value: 'keep@test.example', origin: 'invite', status: 'candidate' },
  ]);
  const fake = 'contact:email:fake-one@test.example', lab = 'contact:email:ann@lab.example', keep = 'contact:email:keep@test.example';
  await call('setShare', { [fake]: 'agent', [lab]: 'agent' });
  // the owner said two of them are not theirs: the rows stay, so a later invitation does not offer them again
  for (const k of [fake, lab]) await call('contactConfirm', k, false);
  const drop = (body, key = true) => f.http(`/__test/relay/admin/contact-seed/${handle}`, { method: 'DELETE', body,
    headers: { 'x-test-real-person': '1', ...(key ? { 'x-relay-key': 'runtime-operations-key' } : {}) } });
  // refused before anything is read or written
  assert.equal((await drop({ status: 'rejected' }, false)).status, 401);
  assert.equal((await call('seedList')).length, 3);
  assert.equal((await drop({ keys: 'not-a-list' })).status, 400);
  const res = await drop({ status: 'rejected' });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out, { deleted: 2, left: 1 });
  assert.doesNotMatch(JSON.stringify(out), /@/, 'counts only, never the values');
  assert.deepEqual((await call('seedList')).map((r) => r.key), [keep]);
  const modes = Object.fromEntries((await call('shareList')).items.filter((x) => x.kind === 'contact').map((x) => [x.key, x.mode]));
  assert.equal(modes[lab], 'agent', 'a contact their own page holds keeps its choice');
  assert.equal(modes[fake], undefined, 'a given one leaves with its choice');
  assert.deepEqual(await (await drop({ keys: [keep] })).json(), { deleted: 1, left: 0 });
  await f.restart();
  assert.deepEqual(await call('seedList'), []);
});

test('PersonAgent gives a seeded contact to someone else only once it is confirmed and open to them', async t => {
  const prompts = [];
  const f = await fixture(t, { bindings: { OPENROUTER_API_KEY: 'fixture', TEXT_MODEL: 'fixture-model', PERSON_MODEL: 'fixture/person-model', PREFETCH: 'off' },
    modelAnswer(messages) { prompts.push(messages[0].content); return 'Fixture answer.'; } });
  const handle = 'seed-ask-fixture';
  const call = (op, ...args) => f.person(handle, op, ...args);
  const items = [{ id: 'C1', source_id: 'S1', kind: 'note', read: 'db', title: 'Public note' }];
  await call('loadAll', { kv: {
    profile: { handle, name: 'Fixture', sourceIndex: [{ id: 'S1', label: 'Public note' }] },
    'prompt:self': { text: 'Fixture voice', at: new Date().toISOString(), v: 5 }, 'persona:v2': {}, 'style:v5': 'Fixture voice', 'catalog:v2': { items },
  }, chunks: [{ source_id: 'S1', project: 'Public note', url: '', idx: 0, role: 'self', vec: '[1]', text: 'Public note body' }] });
  await call('seedContacts', [{ kind: 'email', value: 'cand@home.example', status: 'candidate' }, { kind: 'phone', value: '+33 6 12 34 56 78', status: 'confirmed' }]);
  const ask = async (grant) => { prompts.length = 0; await call('ask', 'How do I reach them?', [], '', null, { grant }); return prompts.join('\n'); };
  const visitor = { level: 'all', asker: 'web-visitor' };
  let seen = await ask(visitor);
  assert.doesNotMatch(seen, /cand@home\.example/, 'never an unconfirmed one');
  assert.doesNotMatch(seen, /\+33 6 12/, 'a seeded contact waits for its owner by default');
  await call('setShare', { 'contact:phone:+33612345678': 'agent' });
  seen = await ask(visitor);
  assert.match(seen, /phone: \+33 6 12 34 56 78/);
  assert.doesNotMatch(seen, /cand@home\.example/);
  const own = await ask({ level: 'all', self: true });
  assert.match(own, /email: cand@home\.example \(candidate\)/);
});

// B15 (11-30): a visitor without an invitation on neu.rip asks through /visitor/chat. The turn runs on a real
// ContactThread with the model stood in: the harness proposes a people search and a knock, neither runs, the model
// hears that networking is by invitation, and the thread joins no event. What it sees is the event's archive and preset
// agents only.
test('a visitor turn reaches only the schedule and papers; people, knocks and joins are never run', async (t) => {
  const harness = [];
  const f = await fixture(t, {
    bindings: { HARNESS: 'on', OPENROUTER_API_KEY: 'fixture', TEXT_MODEL: 'fixture-model', ROUTER_MODEL: 'fixture-router', CTX_JUDGE: 'off', JEV_TOPIC: 'off' },
    modelAnswer(messages) {
      const user = messages.at(-1)?.content || '';
      const first = messages.find((m) => m.role === 'user')?.content || '';
      if (!/^STATE:/.test(first)) return '{}';
      harness.push(messages.map((m) => m.content).join('\n---\n'));
      if (harness.length === 1) return JSON.stringify({ lang: 'en', calls: [{ tool: 'find_people', args: { need: 'RLHF people' } }, { tool: 'knock', args: { to: 'ann', note: 'hi' } }], say: '' });
      return JSON.stringify({ lang: 'en', say: /closed: this visitor has no invitation/.test(user) ? 'Networking is by invitation; the schedule and papers are open.' : 'UNEXPECTED' });
    },
  });
  const response = await f.http('/__test/relay/visitor/chat', {
    method: 'POST', body: { contact: 'web-visitor1234', text: 'find me people working on RLHF and knock ann', node: 'neurips-2026' },
    headers: { origin: '', 'x-andbot-request': '', 'x-bridge-key': 'runtime-bridge-credential', 'x-test-real-contact': '1' },
  });
  assert.equal(response.status, 200);
  const turn = await response.json();
  assert.equal(turn.reply, 'Networking is by invitation; the schedule and papers are open.');
  assert.equal(harness.length, 2, 'the model heard back once');
  const [one, two] = harness;
  assert.match(one, /a visitor on .* web page without an invitation/);
  // whom the turn could reach: the event's archive and preset agents, nobody else
  const reach = one.split('PEOPLE IN REACH:\n')[1].split('\n\n')[0].split('\n').filter(Boolean);
  assert.ok(reach.length >= 2 && reach.every((l) => /\[(preset agent|the event)/.test(l)), reach.join(' | '));
  assert.equal((two.match(/closed: this visitor has no invitation/g) || []).length, 2, 'both calls were refused');
  // nothing reached a person, a search or the room; the thread is in no event and owns nothing
  assert.ok(!f.outgoing.some((o) => !/openrouter\.ai/.test(o.url)), f.outgoing.map((o) => o.url).join(' '));
  const derived = 'web-b' + (await import('node:crypto')).createHash('sha256').update('bridge-v1:web-visitor1234').digest('hex').slice(0, 14);
  assert.deepEqual(await f.thread(`${derived}|enam`, 'nodesOf'), []);
  // the mark held for that turn only: the same thread outside it reaches as any thread does
  const after = await f.thread(`${derived}|enam`, 'reachNow', derived);
  assert.equal(after.visitor, undefined);
  assert.equal(after.gated, true, 'a thread with no agent of its own, as before');
});
