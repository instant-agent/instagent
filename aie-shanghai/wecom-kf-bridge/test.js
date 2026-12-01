// Self-test, offline: a fake WeCom API and a fake assistant on localhost, the bridge in between.   node test.js
// Checks the callback crypto, the URL check, a user entering through a code link, a question and its answer.
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");

const listen = (fn) => new Promise((ok) => { const s = http.createServer(fn).listen(0, "127.0.0.1", () => ok(s)); });
const body = (req) => new Promise((ok) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => ok(b)); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const calls = [], asked = [];
  // fake WeCom: one 客服账号 with an enter_session event and a text from the same WeChat user
  const wecom = await listen(async (req, res) => {
    const u = new URL(req.url, "http://x"), b = req.method === "POST" ? JSON.parse((await body(req)) || "{}") : {};
    calls.push({ api: u.pathname.replace("/cgi-bin/", ""), body: b });
    let out = { errcode: 0, errmsg: "ok" };
    if (u.pathname.endsWith("/gettoken")) out = { errcode: 0, access_token: "T1", expires_in: 7200 };
    if (u.pathname.endsWith("/kf/sync_msg")) out = b.cursor ? { errcode: 0, next_cursor: "c2", has_more: 0, msg_list: [] } : {
      errcode: 0, next_cursor: "c1", has_more: 1, msg_list: [
        { msgid: "m1", open_kfid: "wkTEST", origin: 4, msgtype: "event", event: { event_type: "enter_session", open_kfid: "wkTEST", external_userid: "wmUSER1", scene_param: "aiesh26", welcome_code: "W1" } },
        { msgid: "m2", open_kfid: "wkTEST", external_userid: "wmUSER1", origin: 3, msgtype: "text", text: { content: "上海站有哪些讲 agent 基础设施的演讲？" } },
        { msgid: "m2", open_kfid: "wkTEST", external_userid: "wmUSER1", origin: 3, msgtype: "text", text: { content: "（重复推送，应忽略）" } },
        { msgid: "m3", open_kfid: "wkTEST", external_userid: "wmUSER1", origin: 3, msgtype: "image", image: { media_id: "x" } },
      ] };
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(out));
  });
  // fake assistant: an answer with a picture card, an address to drop and a name to show differently
  const upstream = await listen(async (req, res) => {
    asked.push(JSON.parse(await body(req)));
    const reply = ["有三场和 agent 基础设施有关。", "[[img:/api/d/abc123def4567890/c1.jpg]] 第一场：沙盒和运行时。", "OldName 会帮你约讲者。", "报名入口：https://lab.old.example/join?c=AIESH26", "参考 (old.example/d/abc)", "x".repeat(2500)].join("\n\n");
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ reply }));
  });

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kf-test-"));
  Object.assign(process.env, {
    WECOM_CORP_ID: "wwTESTCORP", WECOM_SECRET: "s", WECOM_TOKEN: "tok", WECOM_AES_KEY: "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG",
    WECOM_API_BASE: `http://127.0.0.1:${wecom.address().port}`, UPSTREAM_API: `http://127.0.0.1:${upstream.address().port}/api/chat`,
    RENAME: "OldName=AIE shanghai", DROP_LINKS: "old.example", DATA_DIR: dataDir,
  });
  const B = require("./server.js");
  const bridge = await listen(B.handle), base = `http://127.0.0.1:${bridge.address().port}/wecom/kf`;
  const K = process.env.WECOM_AES_KEY, T = process.env.WECOM_TOKEN, CORP = process.env.WECOM_CORP_ID;

  // 1. crypto round trip
  assert.equal(B.decrypt(K, B.encrypt(K, "你好 hello", CORP), CORP), "你好 hello");
  assert.throws(() => B.decrypt(K, B.encrypt(K, "x", "wwOTHER"), CORP));

  // 2. URL check (GET when the address is saved in the admin console)
  const echo = B.encrypt(K, "1234567890", CORP), ts = "1700000000", nonce = "n1";
  let r = await fetch(`${base}?msg_signature=${B.signature(T, ts, nonce, echo)}&timestamp=${ts}&nonce=${nonce}&echostr=${encodeURIComponent(echo)}`);
  assert.equal(await r.text(), "1234567890");
  r = await fetch(`${base}?msg_signature=bad&timestamp=${ts}&nonce=${nonce}&echostr=${encodeURIComponent(echo)}`);
  assert.equal(r.status, 403);

  // 3. the callback: answered "success" at once, then the work
  const inner = `<xml><ToUserName><![CDATA[${CORP}]]></ToUserName><CreateTime>1700000000</CreateTime><MsgType><![CDATA[event]]></MsgType><Event><![CDATA[kf_msg_or_event]]></Event><Token><![CDATA[CBTOKEN]]></Token><OpenKfId><![CDATA[wkTEST]]></OpenKfId></xml>`;
  const enc = B.encrypt(K, inner, CORP);
  const t0 = Date.now();
  r = await fetch(`${base}?msg_signature=${B.signature(T, ts, nonce, enc)}&timestamp=${ts}&nonce=${nonce}`, { method: "POST", body: `<xml><ToUserName><![CDATA[${CORP}]]></ToUserName><Encrypt><![CDATA[${enc}]]></Encrypt><AgentID><![CDATA[1000002]]></AgentID></xml>` });
  assert.equal(await r.text(), "success");
  assert.ok(Date.now() - t0 < 1000, "callback must be answered at once");
  for (let i = 0; i < 50 && calls.filter((c) => c.api === "kf/send_msg").length < 3; i++) await sleep(100);

  const syncs = calls.filter((c) => c.api === "kf/sync_msg");
  assert.equal(syncs.length, 2, "pulls until has_more is 0");
  assert.equal(syncs[0].body.token, "CBTOKEN"); assert.equal(syncs[1].body.cursor, "c1");
  const welcome = calls.find((c) => c.api === "kf/send_msg_on_event");
  assert.equal(welcome.body.code, "W1"); assert.match(welcome.body.text.content, /AIE shanghai/);
  assert.equal(calls.find((c) => c.api === "kf/service_state/trans").body.service_state, 1);

  assert.equal(asked.length, 1, "the repeated message id is ignored");
  assert.equal(asked[0].node, "aie-shanghai-2026", "the code in the link picks the event");
  assert.equal(asked[0].lang, "zh-Hans"); assert.match(asked[0].contact, /^web-[0-9a-f]{12}$/);
  assert.ok(!JSON.stringify(asked[0]).includes("wmUSER1"), "the WeChat user id is not sent upstream");

  const sent = calls.filter((c) => c.api === "kf/send_msg").map((c) => c.body);
  assert.ok(sent.every((m) => m.touser === "wmUSER1" && m.open_kfid === "wkTEST" && m.msgtype === "text"));
  assert.ok(sent.some((m) => /只看得懂文字/.test(m.text.content)), "an image gets the text-only note");
  const answer = sent.filter((m) => !/只看得懂文字/.test(m.text.content)).map((m) => m.text.content);
  assert.ok(answer.length >= 2 && answer.length <= 5);
  assert.ok(answer.every((m) => Buffer.byteLength(m) <= 2048));
  const all = answer.join("\n\n");
  assert.match(all, /第一场：沙盒和运行时。/); assert.doesNotMatch(all, /\[\[img:|\/api\/d\//);
  assert.match(all, /AIE shanghai 会帮你约讲者/); assert.doesNotMatch(all, /OldName|old\.example/i);
  assert.doesNotMatch(all, /报名入口|参考/, "a line that only pointed at a dropped address goes");

  // 4. state kept for the next start: the cursor and the user's event
  const st = JSON.parse(fs.readFileSync(path.join(dataDir, "state.json"), "utf8"));
  assert.equal(st.cursor.wkTEST, "c2"); assert.equal(st.users.wmUSER1.node, "aie-shanghai-2026");

  // 5. rewriting on its own
  assert.equal(B.rewrite("OldName 帮你找讲者。也可以看 a.old.example 上的介绍。\n详见 www.old.example/d/x（三页）\nSee https://old.example/j. OldName remembers."), "AIE shanghai 帮你找讲者。\nAIE shanghai remembers.");
  assert.equal(B.rewrite("OldName.\nmail@OldName"), "AIE shanghai.\nmail@OldName");

  console.log(`all checks passed (${answer.length} answer messages, ${calls.length} WeCom calls)`);
  for (const s of [wecom, upstream, bridge]) s.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
