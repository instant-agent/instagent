import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../material-reader.js";

test("operator-selected conversion sends the original fixture to the configured account", async t => {
  const key = "fictional-converter-key", account = "1".repeat(32), file = new Blob(["fixture"]);
  const selected = { INTERCONTEXT_NETWORK: "off", DOCUMENT_PROVIDER: "cloudflare", DOCUMENT_ACCOUNT_ID: account };
  let sent = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${account}/ai/tomarkdown`);
    assert.equal(options.headers.authorization, "Bearer " + key);
    assert.equal(options.redirect, "manual");
    assert.equal(await options.body.get("files").text(), "fixture");
    sent++;
    return Response.json({ success: true, result: [{ format: "markdown", data: "# file\n## Metadata\ninfo\n## Contents\nFictional material" }] });
  });
  await assert.rejects(convert(selected, "sample.pdf", file), /DOCUMENT_API_TOKEN/);
  assert.equal(sent, 0);
  assert.equal(await convert({ ...selected, DOCUMENT_API_TOKEN: key }, "sample.pdf", file), "Fictional material");
  assert.equal(sent, 1);
});
