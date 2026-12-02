import assert from "node:assert/strict";
import test from "node:test";
import worker from "../../relink-onepager/neurips-site/worker.js";
import { setLogSink } from "../../relink-relay/live/observability.js";

test("the local session route logs bounded reasons for rejected origins", async () => {
  const records = [];
  setLogSink(record => records.push(record));
  const env = {
    INTERCONTEXT_NETWORK: "off",
    RELAY: { fetch: () => { throw new Error("Rejected requests must stay at the site"); } },
  };
  for (const [origin, reason] of [[null, "origin_missing"], ["null", "origin_opaque"], ["https://fixture.invalid", "origin_mismatch"]]) {
    const headers = new Headers({ cookie: "__Host-andbot_session=fixture-cookie" });
    if (origin !== null) headers.set("origin", origin);
    const request = new Request("http://localhost/api/identity/session", { method: "POST", headers });
    const response = await worker.fetch(request, env, { waitUntil() {} });
    assert.equal(response.status, 403);
    if (origin === null) {
      assert.deepEqual(await response.json(), { ok: false, error: "forbidden_origin" });
    } else {
      assert.equal(await response.text(), "Unexpected origin");
    }
    const record = records.findLast(entry => entry.event === "web.session_origin.rejected");
    assert.equal(record?.reason, reason);
    assert.equal(record?.http_route, "/api/identity/session");
  }
  assert.equal(records.filter(entry => entry.event === "web.session_origin.rejected").length, 3);
  assert.doesNotMatch(JSON.stringify(records), /fixture-cookie|fixture\.invalid/);
});
