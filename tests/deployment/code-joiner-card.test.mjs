// Code joiners get their card on neu.rip (11-27, main): the site asks the relay whose bot this browser's session owns
// (/whoami, the session's own owner only) and reads the draft that bot was built from, as an invitation's person.
// A bot built from nothing prepared (no draft row) is read from the relay's profile of it (11-30, the user on "新用户进不了
// 设置页": 修复直接开), so the settings page opens for them as well. Run through the worker's own /me.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import worker from "../../relink-onepager/neurips-site/worker.js";
const relay = fs.readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");

// the test relay (NR_DEFAULT_ENV "test"): /whoami gives the session's bot, /a/<h>/profile its profile
function envOf({ handle = "webbuilt", draft = null, profile = { handle: "webbuilt", name: "Web Built", affiliation: "Lab W", facets: { interest: ["robots"] } } } = {}) {
  const asked = [];
  const STAGING = { async fetch(r) {
    const p = new URL(r.url).pathname;
    asked.push({ path: p, cookie: r.headers.get("cookie") || "" });
    if (p === "/whoami") return Response.json(handle ? { handle } : {});
    if (p === `/a/${handle}/profile` && profile) return Response.json(profile);
    return new Response("{}", { status: 404 });
  } };
  const PC = { prepare: (sql) => ({ bind: (...a) => ({ first: async () => /from person_draft/.test(sql) ? draft && a.some((s) => s === draft.src) ? { person_id: draft.person_id } : null : null }) }) };
  return { asked, env: { STAGING, PC, TESTENV_CODE: "T3ST", NR_DEFAULT_ENV: "test" } };
}
const me = (env, cookie = "__Host-andbot_session=s1") => worker.fetch(new Request("https://www.neu.rip/me", { headers: cookie ? { cookie } : {} }), env, { waitUntil() {}, passThroughOnException() {} });

test("a bot built here from nothing prepared: /me gives its person and facets from the relay's profile", async () => {
  const { env, asked } = envOf();
  const d = await (await me(env)).json();
  assert.equal(d.person?.handle, "webbuilt");
  assert.equal(d.person?.name, "Web Built");
  assert.deepEqual(d.facets?.interest, [{ en: "robots", zh: "" }]);
  assert.ok(asked.some((x) => x.path === "/whoami" && /__Host-andbot_session=s1/.test(x.cookie)), "asked with the browser's own session");
});

test("a bot built from a draft is still read as that draft's person", async () => {
  const { env, asked } = envOf({ draft: { src: "relay:webbuilt", person_id: "att:abc123" } });
  const d = await (await me(env)).json();
  assert.notEqual(d.person?.handle, "webbuilt", "the draft's person, not the relay profile");
  assert.ok(!asked.some((x) => x.path.startsWith("/a/")), "the relay profile is not read");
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
