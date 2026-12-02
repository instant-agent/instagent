import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import test from "node:test";
import { agentRoutes, fetchAgentUrl } from "../../relink-relay/live/agent-api.js";
import { runRoute } from "../../relink-relay/live/http-routing.js";
import { instantRouteGuards, matchInstantRoute } from "../../relink-relay/live/instant/http-routes.js";
import { fetchPublic, readPublicText } from "../../relink-relay/live/public-fetch.js";
import { startPublicFetch } from "../../scripts/standalone/public-fetch.mjs";

const first = "https://public.example/start";
const second = "https://elsewhere.example/data";

function fakeRequest(calls, response) {
  return (url, options, receive) => {
    const request = new EventEmitter();
    request.end = body => options.lookup(url.hostname, { all: true }, (error, addresses) => {
      if (error) { request.emit("error", error); return; }
      calls.push({ url: url.href, hostname: url.hostname, addresses, headers: options.headers, body });
      const reply = response(url);
      const stream = Object.assign(Readable.from([reply.body || ""]), { statusCode: reply.status || 200, headers: reply.headers || {} });
      receive(stream);
    });
    return request;
  };
}

test("the local egress service checks all addresses and pins each public hop", async t => {
  const resolved = [];
  const calls = [];
  const key = "fixture-key-for-loopback-egress-service";
  const publicIPv4 = { address: "93.184.216.34", family: 4 };
  const publicIPv6 = { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 };
  const service = await startPublicFetch(key, {
    resolve: async host => {
      resolved.push(host);
      return host === "private.example" ? [publicIPv4, { address: "192.168.1.9", family: 4 }] : [publicIPv6, publicIPv4];
    },
    requestHttps: fakeRequest(calls, url => url.href === first ? { status: 302, headers: { location: second } } : { body: "public data" }),
  });
  t.after(service.close);
  const env = { LOCAL_PUBLIC_FETCH_URL: service.origin, LOCAL_PUBLIC_FETCH_KEY: key };
  const forbidden = await fetchPublic("https://private.example/", { env });
  assert.equal(forbidden.response.status, 502);
  assert.deepEqual(calls, []);

  const denied = await fetchPublic(first, { env: { ...env, LOCAL_PUBLIC_FETCH_KEY: "invalid" } });
  assert.equal(denied.response.status, 404);
  assert.deepEqual(resolved, ["private.example"]);

  const result = await fetchPublic(first, { env, headers: { Authorization: "Bearer fixture", "X-OR-Key": "fixture" } });
  assert.equal(result.url, second);
  assert.equal(await result.response.text(), "public data");
  assert.deepEqual(resolved, ["private.example", "public.example", "elsewhere.example"]);
  assert.deepEqual(calls.map(call => call.addresses), [[publicIPv6, publicIPv4], [publicIPv6, publicIPv4]]);
  assert.equal(calls[0].headers.authorization, "Bearer fixture");
  assert.equal(calls[1].headers.authorization, undefined);
  assert.equal(calls[1].headers["x-or-key"], undefined);
});

test("the public response limit rejects streaming input without a length header", async () => {
  const response = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(4)); controller.enqueue(new Uint8Array(4)); controller.close(); },
  }));
  assert.equal(await readPublicText(response, 6), null);
  assert.equal(await readPublicText(new Response("公开"), 6), "公开");
});

test("agent checks preserve authorized public discovery and explicit local peers", async t => {
  const outbound = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    outbound.push([url, options.redirect]);
    return Response.json({ supportedInterfaces: [{ protocolBinding: "JSONRPC", url: "https://agent.example/invoke" }] });
  });
  const verify = async (payload, authorized, env = {}) => {
    const url = new URL("https://relay.example/admin/endpoint-check");
    const request = new Request(url, { method: "POST", body: JSON.stringify(payload) });
    return agentRoutes(request, env, url, {
      protocols: ["a2a"], authed: () => authorized,
      channelAsk: async (_env, _handle, endpoint, question) => {
        assert.equal(endpoint.url, "https://agent.example/invoke");
        return { answer: question.question.match(/AB-[a-f0-9]+/i)[0] };
      },
    });
  };
  assert.equal((await verify({ card_url: "https://agent.example/card" }, false)).status, 401);
  assert.equal(outbound.length, 0);
  assert.deepEqual(await (await verify({ card_url: "https://127.0.0.1/card" }, true)).json(), { error: "bad_url" });
  assert.equal(outbound.length, 0);
  assert.equal((await (await verify({ card_url: "https://agent.example/card" }, true)).json()).ok, true);
  await assert.rejects(fetchAgentUrl({}, "http://localhost:8080/agent"));
  await fetchAgentUrl({ AGENT_CHECK_LOCAL: "1" }, "http://localhost:8080/agent");
  assert.deepEqual(outbound, [["https://agent.example/card", "manual"], ["http://localhost:8080/agent", "manual"]]);
});

test("DingTalk status is read-only and only a local operator can bootstrap configured apps", async () => {
  const calls = [];
  const env = { LOG_ENV: "local", INTERCONTEXT_NETWORK: "off", DINGTALK_APP_KEY: "fixture", DINGTALK_APP_SECRET: "fictional-secret" };
  const route = async (path, method, admin, environment = env) => {
    const url = new URL(path, "http://localhost");
    const request = new Request(url, { method });
    return runRoute(matchInstantRoute(request, url), request, url, {
      env: environment, json: (value, status) => Response.json(value, { status }), isAdmin: () => admin,
      doStub: (_, id) => ({
        dingtalkStatus: async () => { calls.push(["status", id]); return { connected: true, last_error: null }; },
        dingtalkStart: async key => { calls.push(["start", id, key]); },
      }),
    }, instantRouteGuards);
  };
  assert.deepEqual(await (await route("/dingtalk/status", "GET", false)).json(), { connected: true });
  assert.deepEqual(calls, [["status", "_dingtalk_link"]]);
  assert.equal((await route("/admin/dingtalk/start", "POST", false)).status, 401);
  assert.equal((await route("/admin/dingtalk/start", "POST", true, { ...env, LOG_ENV: "production" })).status, 404);
  assert.deepEqual(calls, [["status", "_dingtalk_link"]]);
  assert.deepEqual(await (await route("/admin/dingtalk/start", "POST", true)).json(), { attempted: 1, failed: 0 });
  assert.deepEqual(calls.at(-1), ["start", "_dingtalk_link", ""]);
});
