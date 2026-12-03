import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import worker from "../../relink-onepager/neurips-site/worker.js";
const relay = fs.readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");

function envOf({ handle = "webbuilt", profile = { handle: "webbuilt", name: "Web Built", affiliation: "Lab W", facets: { interest: ["robots"] } } } = {}) {
  const asked = [];
  const RELAY = { async fetch(r) {
    const p = new URL(r.url).pathname;
    asked.push({ path: p, cookie: r.headers.get("cookie") || "" });
    if (p === "/whoami") return Response.json({ handle });
    if (p === `/a/${handle}/profile` && profile) return Response.json(profile);
    return new Response("{}", { status: 404 });
  } };
  return { asked, env: { RELAY } };
}
const me = (env, cookie = "__Host-andbot_session=s1") => worker.fetch(new Request("http://localhost/me", { headers: cookie ? { cookie } : {} }), env, { waitUntil() {}, passThroughOnException() {} });

test("a bot built here from nothing prepared: /me gives its person and facets from the relay's profile", async () => {
  const { env, asked } = envOf();
  const d = await (await me(env)).json();
  assert.equal(d.person?.handle, "webbuilt");
  assert.equal(d.person?.name, "Web Built");
  assert.deepEqual(d.facets?.interest, [{ en: "robots", zh: "" }]);
  assert.ok(asked.some((x) => x.path === "/whoami" && /__Host-andbot_session=s1/.test(x.cookie)), "asked with the browser's own session");
});

test("no session, or a session owning no bot: no person", async () => {
  for (const [cookie, handle] of [["", "webbuilt"], ["__Host-andbot_session=s1", ""]]) {
    const { env, asked } = envOf({ handle });
    const d = await (await me(env, cookie)).json();
    assert.equal(d.person, undefined);
    if (!cookie) assert.equal(asked.length, 0, "the relay is not asked without a session");
  }
});

test("the relay's /whoami answers only for the session's own owner", () => {
  const f = relay.slice(relay.indexOf("async function publicWhoami"), relay.indexOf('__name(publicWhoami'));
  assert.match(f, /validIdentityWrite\(req\)/);
  assert.match(f, /webPrincipal\(req, env\)/);
  assert.match(f, /ownerOf\(env, session\)/);
});
