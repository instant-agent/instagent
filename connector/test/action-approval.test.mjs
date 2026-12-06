import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { stageAction, takeAction } from "../action-approval.js";
import { connectorApprovalCommand, confirmConnectorAction } from "../../instagent/connector-approval.js";

const requireWorker = createRequire(new URL("../../model-gateway/worker/package.json", import.meta.url));
const { Miniflare } = requireWorker("miniflare");

test("approval expires and stale commands cannot consume a newer action", async () => {
  const saved = new Map();
  const storage = {
    put: async (key, value) => saved.set(key, value),
    get: async key => saved.get(key),
    delete: async key => saved.delete(key),
    transaction: fn => fn(storage),
  };
  const first = await stageAction(storage, { type: "service", options: { tool: "first" } }, 100);
  const next = await stageAction(storage, { type: "service", options: { tool: "next" } }, 200);
  assert.equal(await takeAction(storage, first.code, 300), null);
  assert.equal(await takeAction(storage, next.code, 600_200), null);
  assert.equal(saved.size, 0);
});

test("only raw confirmation from the signed-in, currently bound browser reaches Connect", async () => {
  const session = { contact: "web-s111111111111", handle: "fixture" };
  const code = connectorApprovalCommand("Confirm action " + "ab".repeat(12));
  assert.equal(code, "ab".repeat(12));
  assert.equal(connectorApprovalCommand("Please Confirm action " + code), null);
  let calls = 0;
  const input = {
    code, contact: session.contact, principal: session, currentSession: async () => session, ownerOf: async () => "fixture",
    connect: { confirmAction: async (owner, received) => {
      assert.equal(owner, "agent:fixture");
      assert.equal(received, code);
      calls++;
      return { ok: true };
    } },
  };
  await confirmConnectorAction({ ...input, principal: null });
  await confirmConnectorAction({ ...input, ownerOf: async () => "new-owner" });
  await confirmConnectorAction({ ...input, currentSession: async () => null });
  assert.equal(calls, 0);
  assert.match(await confirmConnectorAction(input), /completed/);
  assert.equal(calls, 1);
  const unclaimed = { contact: session.contact, handle: null };
  const unclaimedReply = await confirmConnectorAction({
    ...input, principal: unclaimed, currentSession: async () => unclaimed, ownerOf: async () => null,
    connect: { async confirmAction(owner) { assert.equal(owner, session.contact); return { ok: true }; } },
  });
  assert.match(unclaimedReply, /completed/);
});

test("local Connect runs reads directly, approves only reviewed arguments, and consumes approval once", async t => {
  const writes = [];
  const reads = [];
  let pauseMetadata;
  const runtime = new Miniflare({ workers: [
    {
      name: "relay-fixture", modules: true, compatibilityDate: "2026-06-11", compatibilityFlags: ["nodejs_als"],
      serviceBindings: { CONNECT: { name: "connect", entrypoint: "Connect" } },
      durableObjects: { VAULT: { className: "Vault", scriptName: "connect" } },
      script: `export default { async fetch(request, env) {
        const [method, owner, ...args] = await request.json();
        if (method === "seed") {
          await env.VAULT.get(env.VAULT.idFromName(owner)).saveConn(owner, "gmail", "composio", { uid: "fixture", account: args[0] });
          return Response.json({ ok: true });
        }
        return Response.json(await env.CONNECT[method](owner, ...args));
      } }`,
    },
    {
      name: "connect", modules: true, compatibilityDate: "2026-06-11", compatibilityFlags: ["nodejs_als"],
      modulesRoot: fileURLToPath(new URL("../../", import.meta.url)),
      scriptPath: fileURLToPath(new URL("../worker.js", import.meta.url)),
      modulesRules: [{ type: "ESModule", include: ["**/*.js"] }],
      durableObjects: { VAULT: { className: "Vault", useSQLite: true } },
      bindings: { INTERCONTEXT_NETWORK: "off", COMPOSIO_API_KEY: "fixture", VAULT_KEY: Buffer.alloc(32, 7).toString("base64") },
      outboundService: async req => {
        const path = new URL(req.url).pathname;
        if (path.endsWith("/tools/GMAIL_READ")) return Response.json({ toolkit: "gmail", tags: ["readOnlyHint"] });
        if (path.endsWith("/tools/GMAIL_DELETE")) {
          if (pauseMetadata) {
            pauseMetadata.started.resolve();
            await pauseMetadata.resume.promise;
          }
          return Response.json({ toolkit: "gmail", tags: ["destructiveHint"] });
        }
        if (path.endsWith("/execute/GMAIL_READ")) reads.push(await req.json());
        if (path.endsWith("/execute/GMAIL_DELETE")) writes.push(await req.json());
        if (path.endsWith("/execute/proxy")) {
          const call = await req.json();
          if (call.endpoint.endsWith("/messages/send")) writes.push(call);
        }
        return Response.json({ successful: true, data: { id: "fixture" } });
      },
    },
  ] });
  t.after(() => runtime.dispose());
  const owner = "agent:fictional";
  const call = async (method, account, ...args) => {
    const response = await runtime.dispatchFetch("https://relay.example/", {
      method: "POST", body: JSON.stringify([method, account, ...args]),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  await call("seed", owner, "account-first");
  assert.equal((await call("svcRun", owner, { tool: "GMAIL_READ" })).ok, true);
  assert.equal(reads.length, 1);
  const removal = await call("svcRun", owner, { tool: "GMAIL_DELETE", args: { id: "chosen" }, confirmed: true });
  assert.equal(removal.needs, "approval");
  assert.equal(removal.preview.args.id, "chosen");
  assert.equal(writes.length, 0);
  assert.equal((await call("confirmAction", "agent:another", removal.code)).ok, undefined);
  const confirmations = await Promise.all([call("confirmAction", owner, removal.code), call("confirmAction", owner, removal.code)]);
  assert.equal(confirmations.filter(x => x.ok).length, 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].arguments.id, "chosen");
  assert.equal((await call("confirmAction", owner, removal.code)).receipt, "completed");

  const inFlight = await call("svcRun", owner, { tool: "GMAIL_DELETE", args: { id: "interleaved" } });
  pauseMetadata = { started: Promise.withResolvers(), resume: Promise.withResolvers() };
  const approving = call("confirmAction", owner, inFlight.code);
  await pauseMetadata.started.promise;
  try { await call("seed", owner, "account-interleaved"); }
  finally { pauseMetadata.resume.resolve(); pauseMetadata = undefined; }
  assert.equal((await approving).error, "service connection changed");
  assert.equal(writes.length, 1);

  const message = { to: "recipient@example.com", subject: "Review", text: "Exact fixture body" };
  const stale = await call("sendMail", owner, message);
  assert.equal(stale.needs, "approval");
  assert.equal(writes.length, 1);
  await call("seed", owner, "account-new");
  assert.equal((await call("confirmAction", owner, stale.code)).error, "mailbox changed");
  const next = await call("sendMail", owner, message);
  assert.equal(next.preview.text, message.text);
  assert.equal((await call("confirmAction", owner, next.code)).ok, true);
  assert.equal(writes.length, 2);
  const wire = Buffer.from(writes[1].body.raw, "base64url").toString("utf8");
  assert.match(wire, /To: recipient@example.com\r\nSubject: Review/);
  assert.equal(Buffer.from(wire.split("\r\n\r\n").at(-1), "base64").toString(), message.text);
});
