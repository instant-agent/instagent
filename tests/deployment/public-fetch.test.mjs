import test from "node:test";
import assert from "node:assert/strict";
import { fetchPublic } from "../../relink-relay/live/public-fetch.js";

test("the fetch helper follows a public redirect without forwarding origin credentials", async () => {
  const seen = [];
  const { response, url } = await fetchPublic("https://example.org/file", {
    headers: { authorization: "fixture", accept: "text/plain" },
    fetcher: async (url, options) => {
      const headers = new Headers(options.headers);
      seen.push([url, options.redirect, headers.get("authorization"), headers.get("accept")]);
      return seen.length === 1 ? Response.redirect("https://cdn.example.org/file") : new Response("fixture");
    },
  });
  assert.equal(await response.text(), "fixture");
  assert.equal(url, "https://cdn.example.org/file");
  assert.deepEqual(seen, [
    ["https://example.org/file", "manual", "fixture", "text/plain"],
    ["https://cdn.example.org/file", "manual", null, "text/plain"],
  ]);
});

test("non-public destinations are rejected before the fetcher sees them", async () => {
  const seen = [];
  const fetcher = async (url) => {
    seen.push(url);
    return Response.redirect("https://fixture.localhost/file");
  };
  await assert.rejects(fetchPublic("https://fixture.localhost/file", { fetcher }), /public HTTP/);
  assert.deepEqual(seen, []);
  await assert.rejects(fetchPublic("https://example.org/file", { fetcher }), /public HTTP/);
  assert.deepEqual(seen, ["https://example.org/file"]);
});
