// Every handle's own address at once (11-29, walk 1.3, the user: "我所有那些支持的网址都应该这样吧，只要他选了 handle 之后"):
// <handle>.neu.rip for a handle profiles.js has never heard of is read from the relay; one the relay does not have goes
// to www; the zone's own names pass through to their origin
import test from "node:test";
import assert from "node:assert/strict";
import { profileHost, PROFILES } from "../../relink-onepager/neurips-site/profiles.js";
import worker, { profileOf, shapeProfile } from "../../relink-onepager/neurips-site/worker.js";

test("profileHost takes any handle on the address zones, never the site's own names", () => {
  assert.equal(profileHost("peng.neu.rip"), "peng");
  assert.equal(profileHost("newperson.neu.rip"), "newperson");
  assert.equal(profileHost("newperson.insta.gent"), "newperson");
  assert.equal(profileHost("newperson.neurips.bio"), "newperson");
  for (const h of ["www.neu.rip", "img.neu.rip", "mail.neu.rip", "search.neu.rip", "neu.rip", "newperson.example.com", "a.neu.rip", "9abc.neu.rip"]) assert.equal(profileHost(h), null, h);
  assert.ok(Object.keys(PROFILES).every((h) => profileHost(`${h}.neu.rip`) === h));
});

const relay = (rows) => ({ calls: [], async fetch(r) { this.calls.push(new URL(r.url).pathname); const p = new URL(r.url).pathname; return p in rows ? new Response(JSON.stringify(rows[p]), { status: 200 }) : new Response('{"error":"not_found"}', { status: 404 }); } });

test("profileOf keeps profiles.js first and reads anyone else from the relay, in the same shape", async () => {
  const svc = relay({ "/a/newperson/profile": { handle: "newperson", name: "New Person", affiliation: "Lab X", photo: "https://relink-relay-staging.luckily-app.workers.dev/avatar/newperson.jpg", role: "PhD", venues: ["Sydney", "Mars"], facets: { interest: [{ en: "agents", zh: "智能体" }], skills: [{ en: "RL" }], tools: ["JAX"], intent: [{ en: "never shown" }] } } });
  const env = { STAGING: svc, TESTENV_CODE: "T", NR_DEFAULT_ENV: "test" };
  const known = Object.keys(PROFILES)[0];
  assert.equal(await profileOf(env, known), PROFILES[known]);
  const p = await profileOf(env, "newperson");
  assert.equal(p.name, "New Person");
  assert.equal(p.institution, "Lab X");
  assert.equal(p.photo, "/api/avatar/newperson.jpg");
  assert.deepEqual(p.reach.mine, ["Sydney"]);
  assert.deepEqual(p.facets.interest, [{ en: "agents", zh: "智能体" }]);
  assert.deepEqual(p.facets.skills, [{ en: "RL", zh: "" }]);
  assert.deepEqual(p.facets.tools, [{ en: "JAX", zh: "" }]);
  // kept: a second read asks the relay nothing
  const n = svc.calls.length;
  await profileOf(env, "newperson");
  assert.equal(svc.calls.length, n);
});

test("a relay with no profile read yet still gives the name from the agent card; none at all is no one", async () => {
  const svc = relay({ "/a/cardonly/card": { name: "Card Only (agent)" } });
  const env = { STAGING: svc, TESTENV_CODE: "T", NR_DEFAULT_ENV: "test" };
  assert.equal((await profileOf(env, "cardonly")).name, "Card Only");
  assert.equal(await profileOf(env, "nobodyhere"), null);
  assert.equal(shapeProfile("x", { name: "X", photo: "https://evil.example/x.jpg" }).photo, "");
  assert.equal(shapeProfile("x", { name: "X", photo: "https://relay.and.bot/avatar/x.jpg" }).photo, "/api/avatar/x.jpg");
});

test("an address the relay does not have goes to www, the path kept", async () => {
  const env = { STAGING: relay({}), TESTENV_CODE: "T", NR_DEFAULT_ENV: "test", ASSETS: { fetch: async () => new Response("<html><head></head></html>") } };
  const r = await worker.fetch(new Request("https://ghostperson.neu.rip/context?x=1"), env, { waitUntil() {} });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://www.neu.rip/context?x=1");
});

test("a temporary profile failure neither redirects nor caches a miss, and the next request can recover", async () => {
  const calls = [];
  let failed = true;
  const RELAY = { async fetch(r) {
    calls.push(new URL(r.url).pathname);
    return failed ? Response.json({ error: "profile_check_unavailable" }, { status: 503 }) : Response.json({ name: "Recovered" });
  } };
  const env = { RELAY, ASSETS: { fetch: async () => new Response("<html><head></head></html>") } };
  const page = () => worker.fetch(new Request("https://retryprofile.neu.rip/robots.txt"), env, { waitUntil() {} });
  const response = await page();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(calls, ["/a/retryprofile/profile"]);
  failed = false;
  assert.equal((await page()).status, 200);
  assert.equal(calls.filter(path => path === "/a/retryprofile/profile").length, 2);
});
