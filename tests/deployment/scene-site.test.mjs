// neu.rip's side of a person's own page (11-30, worker.js scenePage / ownerIntro / sceneApi; the user: "owner决定，默认公开，
// 但也可以不启用", "千万不要出现上下文没有隔离好导致问题"): a visitor on <handle>.neu.rip gets the scene page while the relay gives
// a scene and the owner has not turned it off; the owner gets their home with act 1; the dialog goes to that handle's visit
// route on the same relay the page came from, with none of the browser's cookies or our keys
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHmac } from "node:crypto";
import worker from "../../relink-onepager/neurips-site/worker.js";

const LOOK = { template: "orbit", palette: ["#ffd23f", "#3bceac", "#ee4266"], words: [], props: [] };
// a relay stand-in: every call recorded with its path and headers
function relay(name, { profiles = {}, whoami = "" } = {}) {
  const calls = [];
  return { calls, name, async fetch(r) {
    const u = new URL(r.url), h = Object.fromEntries(r.headers);
    calls.push({ path: u.pathname, headers: h, body: r.method === "POST" ? await r.text() : "" });
    const m = u.pathname.match(/^\/a\/([a-z0-9-]+)\/profile$/);
    if (m) return profiles[m[1]] ? Response.json({ handle: m[1], ...profiles[m[1]] }) : Response.json({ error: "not_found" }, { status: 404 });
    if (u.pathname === "/whoami") return Response.json({ handle: whoami });
    if (/^\/a\/[a-z0-9-]+\/visit$/.test(u.pathname)) return new Response(JSON.stringify({ type: "part", text: `from ${name}` }) + "\n" + JSON.stringify({ type: "done" }) + "\n", { headers: { "content-type": "application/x-ndjson" } });
    return Response.json({ error: "not_found" }, { status: 404 });
  } };
}
const ASSETS = { async fetch(r) {
  const p = new URL(r.url).pathname;
  if (p === "/scenes/visit") return new Response("<!doctype html><html><head><title>v</title></head><body>VISIT</body></html>", { headers: { "content-type": "text/html" } });
  return new Response("<!doctype html><html><head><title>spa</title></head><body>SPA</body></html>", { headers: { "content-type": "text/html", etag: '"abc"' } });
} };
const prof = (extra = {}) => ({ name: "Ann Lee", affiliation: "MIT", role: "PhD", scene_page: true, look: LOOK, ask: true, ...extra });
const get = (url, cookie = "", env) => worker.fetch(new Request(url, { headers: cookie ? { cookie } : {} }), env, { waitUntil() {} });
const data = (html) => { const m = html.match(/<script id="scene-data" type="application\/json">([\s\S]*?)<\/script>/); return m ? JSON.parse(m[1]) : null; };
const KEY = "test-invite-key";
const tokenFor = (h) => `h${h}.${createHmac("sha256", KEY).update(`nr-invite-v1:h${h}`).digest().subarray(0, 12).toString("base64url")}`;

test("a visitor gets the scene page, with what it draws and nothing of the owner's", async () => {
  const R = relay("prod", { profiles: { annsc: prof() } });
  const env = { RELAY: R, ASSETS, INVITE_KEY: KEY };
  const res = await get("https://annsc.neu.rip/", "", env);
  const html = await res.text();
  assert.match(html, /VISIT/);
  assert.deepEqual(data(html), { handle: "annsc", name: "Ann Lee", affiliation: "MIT", role: "PhD", look: LOOK, ask: true });
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.match(res.headers.get("cache-control"), /private/);
});

test("the switch off, or a relay without scene pages, leaves visitors the door they have today", async () => {
  // switched off (with or without a scene in the answer), a relay with the flag off, and someone who has not confirmed
  // joining (the relay gives their public fields only, as before): the door, never the scene page
  for (const [h, p] of [["offsc", prof({ scene_page: false })], ["offsd", { name: "Ann Lee", scene_page: false }], ["flagless", { name: "Ann Lee", affiliation: "MIT" }], ["prebuilt", { name: "Pre Built", affiliation: "", facets: {} }]]) {
    const env = { RELAY: relay("prod", { profiles: { [h]: p } }), ASSETS, INVITE_KEY: KEY };
    const html = await (await get(`https://${h}.neu.rip/`, "", env)).text();
    assert.match(html, /SPA/, h);
    assert.equal(data(html), null, h);
    const api = await worker.fetch(new Request(`https://${h}.neu.rip/api/scene`), env, { waitUntil() {} });
    assert.equal(api.status, 404, h);
  }
});

test("the owner, by their invitation or their session, gets their home with act 1 over it", async () => {
  const env = { RELAY: relay("prod", { profiles: { ownsc: prof() } }), ASSETS, INVITE_KEY: KEY };
  const byInvite = await (await get("https://ownsc.neu.rip/", `nr_inv=${tokenFor("ownsc")}`, env)).text();
  assert.match(byInvite, /SPA/);
  assert.match(byInvite, /<script src="\/scenes\/intro\.js" defer><\/script>/);
  assert.equal(data(byInvite).name, "Ann Lee");
  const R2 = relay("prod", { profiles: { ownsd: prof() }, whoami: "ownsd" });
  const bySession = await (await get("https://ownsd.neu.rip/", "__Host-andbot_session=abc", { RELAY: R2, ASSETS, INVITE_KEY: KEY })).text();
  assert.match(bySession, /intro\.js/);
  // someone else's invitation on this address is a visitor
  const other = await (await get("https://ownsc.neu.rip/", `nr_inv=${tokenFor("bobsc")}`, env)).text();
  assert.match(other, /VISIT/);
});

test("an owner's session on their own address is a visitor on anyone else's, and their cookies never go with the question", async () => {
  const R = relay("prod", { profiles: { bobvis: prof({ name: "Bob" }) }, whoami: "annown" });
  const env = { RELAY: R, ASSETS, INVITE_KEY: KEY, BRIDGE_KEY: "bk", AGENT_VOUCH_KEY: "vk" };
  const ck = `__Host-andbot_session=abc; nr_inv=${tokenFor("annown")}`;
  assert.match(await (await get("https://bobvis.neu.rip/", ck, env)).text(), /VISIT/);
  const res = await worker.fetch(new Request("https://bobvis.neu.rip/api/visit", { method: "POST", headers: { cookie: ck, origin: "https://bobvis.neu.rip", accept: "application/x-ndjson", "content-type": "application/json", "cf-connecting-ip": "5.5.5.5", "x-agent-handle": "annown", "x-invite-key": "forged" }, body: JSON.stringify({ q: "hi" }) }), env, { waitUntil() {} });
  assert.equal(res.status, 200);
  const call = R.calls.at(-1);
  assert.equal(call.path, "/a/bobvis/visit");
  // (the trace headers are the logging's own, observability.js)
  assert.deepEqual(Object.keys(call.headers).filter((k) => !k.startsWith("x-intercontext-")).sort(), ["accept", "cf-connecting-ip", "content-type"]);
  assert.equal(call.body, JSON.stringify({ q: "hi" }));
});

test("the page, its data and the dialog all come from one relay: production by default, the test relay once switched", async () => {
  const P = relay("prod", { profiles: { envsc: prof({ name: "Prod Ann" }) } }), T = relay("test", { profiles: { envsc: prof({ name: "Test Ann" }) } });
  const env = { RELAY: P, STAGING: T, TESTENV_CODE: "TC", ASSETS, INVITE_KEY: KEY };
  const visitOn = async (cookie) => (await (await worker.fetch(new Request("https://envsc.neu.rip/api/visit", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: '{"q":"hi"}' }), env, { waitUntil() {} })).text()).split("\n").map((l) => l && JSON.parse(l)).find((o) => o?.type === "part").text;
  assert.equal(data(await (await get("https://envsc.neu.rip/", "", env)).text()).name, "Prod Ann");
  assert.equal(await visitOn(""), "from prod");
  assert.ok(T.calls.every((c) => !c.path.startsWith("/a/envsc")), "the test relay is not asked for a production page");
  const n = P.calls.length;
  assert.equal(data(await (await get("https://envsc.neu.rip/", "nr_env=test", env)).text()).name, "Test Ann");
  assert.equal(await visitOn("nr_env=test"), "from test");
  assert.ok(P.calls.slice(n).every((c) => !c.path.startsWith("/a/envsc")), "production is not asked for a test page");
  assert.equal(T.calls.at(-1).headers["x-testenv"], "TC");
});

test("the dialog exists only on a person's address, only from that address's own pages", async () => {
  const env = { RELAY: relay("prod", { profiles: { origsc: prof() } }), ASSETS, INVITE_KEY: KEY };
  const post = (host, headers = {}) => worker.fetch(new Request(`https://${host}/api/visit`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: '{"q":"hi"}' }), env, { waitUntil() {} });
  assert.equal((await post("www.neu.rip")).status, 404);
  assert.equal((await post("origsc.neu.rip", { origin: "https://evil.example" })).status, 403);
  assert.equal((await worker.fetch(new Request("https://origsc.neu.rip/api/visit"), env, { waitUntil() {} })).status, 405);
  assert.equal((await worker.fetch(new Request("https://origsc.neu.rip/api/visit", { method: "POST", body: "x".repeat(9000) }), env, { waitUntil() {} })).status, 413);
});

// An invited person entering www by their invitation (11-30, worker.js inviteeScene; the user: "关键这些动画你得和它进入neu.rip的
// 进入动画衔接起来喔这些用户"): their own scene before the welcome, read for the invitation this browser holds only, from the
// store of the relay it talks to, behind the site's SCENE_PAGES
const tokenOf = (who) => `${who}.${createHmac("sha256", KEY).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url")}`;
const SPEC_ROW = (name) => JSON.stringify({ name, template: "form", palette: ["#ffd166", "#06d6a0", "#ef476f"], seed: 5, words: [{ text: "Optimal transport", quote: "SECRET QUOTE" }], props: ["atom"], affiliation: { institution: "Vanderbilt University", role: "Student", quote: "q", url: "https://src.example" }, url: "https://x.example", tags: [{ text: "t" }] });
function pcStore(rows) {
  const asked = [];
  return { asked, prepare(sql) { return { bind(...a) { return { async first() { if (!/scene_spec/.test(sql)) return null; asked.push(a); return rows[a.join("|")] ? { spec: rows[a.join("|")] } : null; }, async all() { return { results: [] }; } }; } }; } };
}
const invEnv = (pc, extra = {}) => ({ RELAY: relay("prod"), STAGING: relay("test"), TESTENV_CODE: "TC", ASSETS, INVITE_KEY: KEY, PC: pc, SCENE_PAGES: "test", NR_DEFAULT_ENV: "test", ...extra });

test("a valid invitation gets its own scene before the welcome, stripped to what the page draws", async () => {
  const pc = pcStore({ "a00000000000a|t": SPEC_ROW("Junzhe Liu"), "a00000000000b|t": SPEC_ROW("Someone Else") });
  const env = invEnv(pc);
  const html = await (await get(`https://www.neu.rip/i/${tokenOf("a00000000000a")}`, "", env)).text();
  assert.match(html, /SPA/);
  assert.match(html, /<script src="\/scenes\/intro\.js" defer><\/script>/);
  const d = data(html);
  assert.equal(d.name, "Junzhe Liu");
  assert.deepEqual(d.look.words, [{ text: "Optimal transport" }]);
  assert.equal(d.affiliation, "Vanderbilt University"); assert.equal(d.role, "Student");
  assert.doesNotMatch(html, /SECRET QUOTE|src\.example|x\.example|a00000000000[ab]/, "no quote, source or id reaches the page");
  assert.deepEqual(pc.asked, [["a00000000000a", "t"]], "only the invitation's own id is read");
  // the same browser later, holding the invitation in its cookie (/t/… lands on / this way)
  const again = await (await get("https://www.neu.rip/", `nr_inv=${tokenOf("a00000000000a")}`, env)).text();
  assert.equal(data(again).name, "Junzhe Liu");
});

test("no invitation, a bad one, or someone else's id in the address: no scene, nothing read", async () => {
  const pc = pcStore({ "a00000000000b|t": SPEC_ROW("Someone Else"), "p42|t": SPEC_ROW("Author") });
  const env = invEnv(pc);
  assert.equal(data(await (await get("https://www.neu.rip/", "", env)).text()), null);
  assert.equal(data(await (await get("https://www.neu.rip/?id=a00000000000b&invitee=a00000000000b", "", env)).text()), null);
  const bad = await get("https://www.neu.rip/i/a00000000000b.AAAAAAAAAAAAAAAA", "", env);
  assert.equal(bad.status, 302);
  assert.equal(data(await (await get("https://www.neu.rip/", "nr_inv=a00000000000b.AAAAAAAAAAAAAAAA", env)).text()), null);
  for (const p of ["/api/scene?id=a00000000000b", "/api/scene"]) assert.equal((await get(`https://www.neu.rip${p}`, "", env)).status, 404);
  assert.deepEqual(pc.asked, [], "the store is never read without a valid invitation");
  // a valid invitation for one person never brings another's scene, whatever the address says
  const mine = data(await (await get("https://www.neu.rip/?invitee=a00000000000b", `nr_inv=${tokenOf("p42")}`, env)).text());
  assert.equal(mine.name, "Author");
  assert.deepEqual(pc.asked, [["p42", "t"]]);
});

test("the test and production stores never cross, and production stays off while SCENE_PAGES is \"test\"", async () => {
  const pc = pcStore({ "p77|t": SPEC_ROW("Test Store"), "p77|p": SPEC_ROW("Prod Store") });
  const tok = `nr_inv=${tokenOf("p77")}`;
  assert.equal(data(await (await get("https://www.neu.rip/", tok, invEnv(pc))).text()).name, "Test Store");
  // a production browser (no test default, not switched): off under "test"
  const prod = invEnv(pc, { NR_DEFAULT_ENV: "" });
  assert.equal(data(await (await get("https://www.neu.rip/", tok, prod)).text()), null);
  assert.ok(pc.asked.every(([, e]) => e === "t"), "production's store not read while off");
  // switched on for everyone: production reads its own store only
  const on = invEnv(pcStore({ "p77|t": SPEC_ROW("Test Store"), "p77|p": SPEC_ROW("Prod Store") }), { NR_DEFAULT_ENV: "", SCENE_PAGES: "on" });
  assert.equal(data(await (await get("https://www.neu.rip/", tok, on)).text()).name, "Prod Store");
  assert.deepEqual(on.PC.asked, [["p77", "p"]]);
  // the switch off: nothing anywhere
  const off = invEnv(pcStore({ "p77|t": SPEC_ROW("Test Store") }), { SCENE_PAGES: undefined });
  assert.equal(data(await (await get("https://www.neu.rip/", tok, off)).text()), null);
  assert.deepEqual(off.PC.asked, []);
});

test('the entry film: act 1 is their scene (the full screen zooms onto it, no restart), act 3 puts them in their city or the middle; one Review & Curate, its save and visitor preview inside', () => {
  const site = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/' + f, import.meta.url), 'utf8');
  const idx = site('index.html'), intro = site('scenes/intro.js'), ctx = site('context.html');
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  assert.match(intro, /if \(sc && sc\.w > 0 && sc\.t < innerHeight && sc\.t \+ sc\.h > 0\) intoScene\(sc, end\);/);
  assert.match(idx, /var you = \[\.5, \.4\], myV = -1; VEN\.forEach\(function\(v, q\)\{ if \(myV < 0 && String\(W0\.venue \|\| ''\)\.indexOf\(v\.k\) >= 0\) \{ myV = q; you = \[v\.c\[0\], v\.c\[1\] \+ \.02\]; \} \}\);/);
  assert.doesNotMatch(idx, /data-savecard>' \+ glyph\('download'\)/);
  assert.match(idx, /e\.data\.nr !== 'save'\) return;/);
  assert.match(ctx, /data-savecard aria-label/);
  assert.match(ctx, /\/\?view=visitor" target/);
  assert.match(w, /if \(sc\.on && \(!own \|\| u\.searchParams\.get\("view"\) === "visitor"\)\) return scenePage\(req, env, u, sc\);/);
});

test('the visitor page: the name where the composition leaves room, gone once talking, @handle above each answer', () => {
  const v = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/visit.html', import.meta.url), 'utf8');
  assert.match(v, /var NAMEPOS = \{ bloom: "tc",[^}]*line: "bl", fiesta: "bl", press: "tl" \};/);
  assert.match(v, /body\.talking \.who \{ opacity:0 !important/);
  assert.match(v, /bubble\("me", t\);\n\s+atLine\(\);/);
  assert.match(v, /function atLine\(\) \{ if \(!P \|\| !\/\^\[a-z0-9\]\[a-z0-9-\]\{1,40\}\$\/\.test\(P\.handle/);
});

test('on a computer the name is centred near the middle: under the picture in act 1, above it on the visitor page', () => {
  const site = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/' + f, import.meta.url), 'utf8');
  assert.match(site('intro.js'), /var wide = innerWidth >= 700;\n\s+if \(wide\) \{ var side = "min\(66vh,560px\)"/);
  assert.match(site('visit.html'), /@media \(min-width:700px\) \{\n\s+\.who, body\.np-tl \.who, body\.np-bl \.who, body\.np-tc \.who \{ order:-1; text-align:center/);
});

test('the film\'s replay button plays the whole entry again from the full-screen act 1', () => {
  const site = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/' + f, import.meta.url), 'utf8');
  assert.match(site('scenes/intro.js'), /window\.nrSceneReplay = function \(\) \{ if \(!document\.getElementById\("scene-intro"\)\) play\(true\); \};/);
  assert.match(site('index.html'), /if \(typeof window\.nrSceneReplay === 'function'\) return window\.nrSceneReplay\(\);/);
  assert.match(site('index.html'), /data-lfre aria-label/);
});

test('the box shows the short capsule of a question; sending it empty asks the full question', () => {
  const v = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/visit.html', import.meta.url), 'utf8');
  assert.match(v, /q\.placeholder = shortCap\(pool\[pi\]\.label \|\| pool\[pi\]\.q\);/);
  assert.match(v, /PROMPT = function \(\) \{ return pi >= 0 && pool\[pi\] \? pool\[pi\]\.q : ""; \};/);
});

test('a name in two scripts shows in one: Latin in English, Chinese only when the whole scene is Chinese', () => {
  const v = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/visit.html', import.meta.url), 'utf8');
  const sceneLocal = new Function(`${v.match(/function sceneLocal\(look, lang, name\) \{[\s\S]*?\n  \}/)[0]}; return sceneLocal;`)();
  const look = { words: [{ text: 'Personalized LLM', t: { zh: '个性化大模型' } }] };
  assert.equal(sceneLocal(look, 'en', '衣鹏 Yi Peng').name, 'Yi Peng');
  assert.equal(sceneLocal(look, 'zh', '衣鹏 Yi Peng').name, '衣鹏');
  assert.equal(sceneLocal({ words: [{ text: 'LLM' }] }, 'zh', '衣鹏 Yi Peng').name, 'Yi Peng');
  assert.equal(sceneLocal(look, 'en', 'Ana Lee').name, 'Ana Lee');
  assert.match(v, /q\.placeholder = spec\.lang === "zh" \? "问问" \+ spec\.name : "Ask about " \+ spec\.name;/);
});

test('a person\'s own page is titled and named by the domain it is on (yusen.neu.rip, peng.insta.gent); the event site keeps neu.rip', async () => {
  const site = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/' + f, import.meta.url), 'utf8');
  const w = site('worker.js'), idx = site('site/index.html'), v = site('site/scenes/visit.html');
  assert.match(w, /<title>\$\{dom\}<\/title>/);
  assert.match(w, /const title = pr \? u\.hostname\.toLowerCase\(\) : "neu\.rip · unofficial"/);
  assert.match(idx, /var BRAND = PHOST \? location\.hostname\.toLowerCase\(\) : 'neu\.rip';/);
  assert.match(v, /document\.title = location\.hostname;/);
});

test('the box shows a few words of a question: at most ~24 characters, cut at a word, no dangling small word', () => {
  const v = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/visit.html', import.meta.url), 'utf8');
  const shortCap = new Function(`${v.match(/function shortCap\(t\) \{[\s\S]*?\n  \}/)[0]}; return shortCap;`)();
  assert.equal(shortCap('Physics to ML, how come?'), 'Physics to ML, how come?');
  assert.equal(shortCap('Terahertz chip for molecular magnets'), 'Terahertz chip…');
  assert.equal(shortCap('How did you move between physics, materials chemistry and machine learning?'), 'How did you move…');
  assert.ok(shortCap('企业级Agent是怎么落地的，有哪些坑').length <= 13);
  assert.match(v, /q\.placeholder = shortCap\(pool\[pi\]\.label \|\| pool\[pi\]\.q\);/);
});

test('a folded handle: its address moves (301) to the profile\'s own handle on the same root, path and query kept', async () => {
  const { default: worker } = await import('../../relink-onepager/neurips-site/worker.js');
  const RELAY = { fetch: async (r) => { const p = new URL(r.url).pathname; return /\/a\/shaoxuan\/profile$/.test(p) ? Response.json({ handle: 'qsx', name: 'Qsx', scene_page: true, look: { template: 'orbit', palette: ['#111111', '#222222', '#333333'] }, ask: true }) : new Response('{}', { status: 404 }); } };
  const env = { RELAY, SCENE_PAGES: 'on', ASSETS: { fetch: async () => new Response('<html><head></head></html>') } };
  const res = await worker.fetch(new Request('https://shaoxuan.insta.gent/?x=1'), env, { waitUntil() {} });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://qsx.insta.gent/?x=1');
});

test('a person\'s own page on their address: peng.insta.gent is i.and.bot as it is; peng.neu.rip keeps the scene page', async () => {
  const { default: worker } = await import('../../relink-onepager/neurips-site/worker.js');
  const f0 = globalThis.fetch, seen = [];
  globalThis.fetch = async (req) => { const r = req instanceof Request ? req : new Request(req); seen.push(r); return new Response('<html>i.and.bot</html>', { headers: { 'content-type': 'text/html', 'set-cookie': 'x=1' } }); };
  try {
    const res = await worker.fetch(new Request('https://peng.insta.gent/about?x=1', { headers: { cookie: 'nr_inv=secret', authorization: 'Bearer t' } }), {}, { waitUntil() {} });
    assert.equal(await res.text(), '<html>i.and.bot</html>');
    assert.equal(seen[0].url, 'https://i.and.bot/about?x=1');
    assert.equal(seen[0].headers.get('cookie'), null); assert.equal(seen[0].headers.get('authorization'), null);
    assert.equal(res.headers.get('set-cookie'), null);
  } finally { globalThis.fetch = f0; }
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  assert.match(w, /!ownLinks && \(lab\[2\] !== "neu\.rip" \|\| u\.pathname === "\/" \|\| u\.pathname === "\/index\.html"\)/);
});

test('a sheet keeps its own conversation; opening a paper, poster or session posts /opened {kind, id} once, nothing rides on chat turns', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.match(i, /ask\(t, false, null, \{ thread: th \}\);/);
  assert.doesNotMatch(i, /unFull\(f\.closest\('\.agenda'\)\); tab\('chat'\); ask\(t\);/);
  assert.match(i, /function keep\(k, t\)\{ if \(restoring \|\| LAYER\) return;/);
  assert.match(i, /fetch\(API \+ '\/opened', \{ method: 'POST', credentials: 'same-origin', headers: connH\(s\), body: JSON\.stringify\(\{ kind: kind, id: String\(id\) \}\) \}\)/);
  assert.match(i, /opened\(b\.dataset\.pk === 'poster' \? 'poster' : 'paper', b\.dataset\.paper\);/);
  assert.match(i, /opened\('session', s\.id\);/);
  assert.doesNotMatch(i, /\bfrom: quiet\b/);
});

test('the sheet event, and a programme answer\'s papers drawn as the sheet\'s own rows', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.match(i, /opened\('sheet', kind === 'poster' \? 'posters' : kind\)/);
  assert.match(i, /opened\('sheet', ''\); card\.remove\(\);/);
  assert.match(i, /pp\.list\.map\(paperRow\)/);
  assert.match(i, /m\.papers\.slice\(0, 12\)\.map\(function\(x\)\{ return x && x\.session \? partSession\(x\) : paperRow\(x\); \}\)/);
  assert.match(i, /function partSession\(x\)\{[\s\S]*?data-slot="' \+ esc\(x\.id\)/);
});

test('people on cards (the user: no photo → their own small scene, never the octopus): the picture is their scene, their avatar (photo over their node scene) sits on it; a hidden figure is the hidden picture alone; the engine has the hidden mode', async () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  const eng = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/engine.js', import.meta.url), 'utf8');
  assert.doesNotMatch(i, /pcOcto/);
  assert.match(i, /if \(p\.hidden && p\.look && p\.handle\) LOOKS\[p\.handle\] = p\.look;/);
  assert.match(i, /LOOKS\[p\.handle\] = p\.look; return '<span class="pscw" data-h="' \+ esc\(String\(p\.handle \|\| ''\)\) \+ '" data-m="' \+ \(small \? 'node' : 'card'\) \+ '"' \+ \(p\.hidden \? ' data-hid="1"' : ''\) \+ '><\/span>'; \}/);
  assert.match(i, /lk = LOOKS\[h\] \|\| pcDefLook\(h\);/);
  assert.match(i, /hidden: el\.getAttribute\('data-hid'\) === '1'/);
  assert.match(i, /\(p\.hidden \? '' : '<span class="pcav">' \+ pcArt\(p, true\) \+ \(ph \? '<img src="/);
  assert.match(i, /var tile = function\(p, i\)\{ var ph = p\.hidden \? '' : pcPhoto\(p\);/);
  assert.match(eng, /if \(opts\.hidden \|\| opts\.stealth\) spec = stealth\(spec\);/);
  assert.match(eng, /root\.Scenes = \{ renderScene, renderMatch, stealth, hidden: stealth,/);
  const { default: worker } = await import('../../relink-onepager/neurips-site/worker.js');
  const RELAY = { fetch: async (r) => { const p = new URL(r.url).pathname; return /\/a\/yusen\/profile$/.test(p) ? Response.json({ handle: 'yusen', name: 'Yusen', scene_page: true, look: { template: 'orbit', palette: ['#111111', '#222222', '#333333'] }, ask: true }) : new Response('{}', { status: 404 }); } };
  const res = await worker.fetch(new Request('https://www.neu.rip/pc/look?h=yusen,nobody,BAD!'), { RELAY, SCENE_PAGES: 'on' }, { waitUntil() {} });
  const o = await res.json();
  assert.deepEqual(Object.keys(o.looks), ['yusen']);
  assert.equal(o.looks.yusen.template, 'orbit');
});

test('neu.rip settings (11-30): defaults Active / Introduce me; a mode tap saves and the network confirms, no words in the person\'s voice; the staging simulator only behind a /t/ link', async () => {
  const site = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/' + f, import.meta.url), 'utf8');
  const c = site('site/context.html'), i = site('site/index.html');
  assert.match(c, /reach: lsp\('nr-mode', 'active'\), mode: lsp\('nr-tone', 'intro'\)/);
  assert.doesNotMatch(i, /Set me to active: go and find the right people for me\./);
  assert.match(i, /body: JSON\.stringify\(\{ reach: MODE \}\)/);
  const { default: worker } = await import('../../relink-onepager/neurips-site/worker.js');
  const seen = [];
  const env = { STAGING: { fetch: async (r) => { seen.push(r.url); return Response.json({ available: true, mode: 'still' }); } }, RELAY: { fetch: async (r) => { seen.push(r.url); return Response.json({ available: true }); } }, TESTENV_CODE: 'T', NR_DEFAULT_ENV: 'test' };
  const plain = await (await worker.fetch(new Request('https://www.neu.rip/api/sim', { method: 'POST', body: '{}' }), env, { waitUntil() {} })).json();
  assert.equal(plain.available, false); assert.equal(seen.length, 0);
});

test('a setting tapped before the bot exists (/self 403 no_bot) is kept, shown as chosen, and sent once the bot is theirs', () => {
  const site = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/' + f, import.meta.url), 'utf8');
  const i = site('index.html'), c = site('context.html');
  assert.match(i, /if \(j && j\.error === 'no_bot'\) \{ pendAdd\(\{ reach: MODE \}\); return; \}/);
  assert.match(c, /if \(e && e\.noBot\) \{ var o = \{\}; o\[k\] = v;[^\n]*pendAdd\(o\); settingsConfirm\(k, v\);/);
  assert.match(c, /settingsQueue = pendSend\(/);
  assert.match(i, /OWN = true; connLoad\(\); viewedLoad\(\); if \(typeof hfPush === 'function'\) hfPush\(\); if \(typeof pendFlush === 'function'\) pendFlush\(\);/);
  assert.match(i, /Promise\.resolve\(typeof CLAIM !== 'undefined' \? CLAIM : null\)\.then\(function\(\)\{ return pendFlush\(\); \}\)/);
  // the keeping itself
  const store = {}; global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const src = c.slice(c.indexOf('  function pendGet(){'), c.indexOf('  function selfCall('));
  const { pendAdd, pendGet, pendSend } = new Function(src + '; return { pendAdd, pendGet, pendSend };')();
  pendAdd({ reach: 'active' }); pendAdd({ mode: 'intro' });
  assert.deepEqual(pendGet(), { reach: 'active', mode: 'intro' });
  return pendSend(async (p) => { assert.deepEqual(p, { reach: 'active', mode: 'intro' }); return true; }).then((ok) => { assert.equal(ok, true); assert.equal(pendGet(), null); delete global.localStorage; });
});

test('a handle page reads the relay the browser lives in, and a missing handle is not asked again for ten minutes', async () => {
  const { profileOf } = await import('../../relink-onepager/neurips-site/worker.js');
  const prod = [], stg = [];
  const env = { RELAY: { fetch: async (r) => { prod.push(new URL(r.url).pathname); return new Response('{}', { status: 404 }); } }, STAGING: { fetch: async (r) => { stg.push(new URL(r.url).pathname); return Response.json({ name: 'Zed' }); } }, TESTENV_CODE: 'T' };
  assert.equal(await profileOf(env, 'zzmissing1', false), null);
  assert.equal(await profileOf(env, 'zzmissing1', false), null);
  assert.deepEqual(prod, ['/a/zzmissing1/profile', '/a/zzmissing1/card'], 'one profile and one card read, then remembered');
  assert.equal((await profileOf(env, 'zzmissing1', true)).name, 'Zed');
  assert.deepEqual(stg, ['/a/zzmissing1/profile']);
});

test('peng.neu.rip: the home path is i.and.bot; the owner links and /context stay the site\'s', async () => {
  const { default: worker } = await import('../../relink-onepager/neurips-site/worker.js');
  const f0 = globalThis.fetch, seen = [];
  globalThis.fetch = async (req) => { seen.push((req instanceof Request ? req : new Request(req)).url); return new Response('<html>i.and.bot</html>', { headers: { 'content-type': 'text/html' } }); };
  try {
    assert.equal(await (await worker.fetch(new Request('https://peng.neu.rip/'), {}, { waitUntil() {} })).text(), '<html>i.and.bot</html>');
    assert.equal(seen[0], 'https://i.and.bot/');
    const n = seen.length;
    await worker.fetch(new Request('https://peng.neu.rip/context'), { ASSETS: { fetch: async () => new Response('ctx') }, RELAY: { fetch: async () => Response.json({ name: 'Peng' }) } }, { waitUntil() {} }).catch(() => null);
    assert.ok(!seen.slice(n).some((x) => x.startsWith('https://i.and.bot')), 'not proxied');
  } finally { globalThis.fetch = f0; }
});

test('the scene engine is revalidated on every load, never served stale (a new template draws at once)', () => {
  const h = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/_headers', import.meta.url), 'utf8');
  assert.match(h, /\/scenes\/\*\n  Cache-Control: public, no-cache/);
});

test('fiesta on the visitor page: the low colour runs to the bottom, the dialog takes it, the send button their brand; the name bottom-left', () => {
  const v = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/visit.html', import.meta.url), 'utf8');
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  assert.match(v, /if \(T\.low\) \{\n      v\.low = T\.low;/);
  assert.match(v, /spec\.brand\.colour : \(spec\.palette \|\| \[\]\)\[1\]/);
  assert.match(v, /fiesta: "bl", press: "tl"/);
  assert.match(w, /pageName = ln && String\(d\.name \|\| ""\)\.toLowerCase\(\)\.includes\(ln\.toLowerCase\(\)\) \? ln : d\.name;/);
});

test('on entry the people the network found are pushed once as cards (/hf/near): hidden figures by ref, no name', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.match(i, /fetch\(API \+ '\/hf\/near', \{ credentials: 'same-origin', headers: connH\(s\) \}\)/);
  assert.match(i, /return \{ handle: it\.ref \|\| 'hf\.none-' \+ \(\+\+HFI\), hidden: true, noknock: !it\.ref, name: pick\(it\.role\)/);
  assert.match(i, /sessionStorage\.setItem\('nr-hfn', '1'\)/);
});

test('a hidden figure carries no @ title on its tile or card (its ref is opaque, never shown)', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(i, /class="ph3" title="@' \+ esc\(p\.handle\)/);
  assert.match(i, /\(p\.hidden \? '' : 'title="@' \+ esc\(p\.handle\) \+ '"'\)/);
});

test('context page: each item says who decides (Agent decides / I approve); Personal domain lists both addresses as visitor previews', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  assert.match(c, /side\('agent', 'octo', 'Agent 决定', 'Agent decides'\) \+ side\('ask', 'me', '我来决定', 'I decide'\)/);   // a two-sided selector since 12-01
  assert.match(c, /aria-label="' \+ t \+ '" title="' \+ t \+ '">' \+ glyph\(g\) \+ '<\/button>'/);   // icons only, the words for screen readers and on hover (12-01)
  assert.match(c, /'<section class="card docs one">' \+ shHead\(\) \+ got \+ pendH/);   // "Auth" over the switches
  const src = c.slice(c.indexOf('function sceneHtml()'), c.indexOf('function peersHtml()'));
  const render = new Function('ME', 'sfx', 'location', 'settingValue', 'esc', 'L', src + ';return sceneHtml();');
  for (const [personal, domains, expected] of [
    [false, ['neu.rip', 'insta.gent'], ['https://orchid.neu.rip', 'https://orchid.insta.gent']],
    [true, ['localhost:8884'], ['http://orchid.localhost:8884']],
  ]) {
    const html = render({ personal, person: { handle: 'orchid' } }, () => domains, { protocol: 'http:' }, () => true, String, (_, en) => en);
    assert.ok(html.includes('Personal domain'));
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]), expected.map(h => h + '/?view=visitor'));
  }
});

test('www without an invitation shows the project page; an invitation, a /t/ browser, ?app or ?invite= open the app; instagent.network serves the same page', async () => {
  const { default: worker } = await import('../../relink-onepager/neurips-site/worker.js');
  const ASSETS = { fetch: async (r) => new Response(new URL(r.url).pathname === '/official/index.html' ? 'OFFICIAL' : '<html><head></head><body>APP</body></html>', { headers: { 'content-type': 'text/html' } }) };
  const get = async (url, headers = {}) => (await worker.fetch(new Request(url, { headers }), { ASSETS }, { waitUntil() {} })).text();
  assert.equal(await get('https://www.neu.rip/'), 'OFFICIAL');
  assert.match(await get('https://www.neu.rip/?app=1'), /APP/);
  assert.match(await get('https://www.neu.rip/?invite=bad'), /APP/);
  const page = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/official/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /href="\/"/);
  assert.match(page, /https:\/\/www\.neu\.rip\/official\/phone-scroll\.mp4/);
  const gate = fs.readFileSync(new URL('../../relink-onepager/relink-gate/worker.js', import.meta.url), 'utf8');
  assert.match(gate, /fetch\("https:\/\/www\.neu\.rip\/official\/index\.html"/);
});

test('the floating + never covers the last row of the panel', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.match(i, /\.todo:has\(\.mfabs\)\{padding-bottom:calc\(96px \+ env\(safe-area-inset-bottom,0px\)\)\}/);
});

test('context: every source the agent holds is a row with its Agent decides / I approve switch, from the relay\'s own list, keyed as the relay keys it', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  assert.match(c, /\(\(SHARE && SHARE\.items\) \|\| \[\]\)\.forEach\(function\(it\)\{ if \(!it \|\| it\.kind === 'contact' \|\| !it\.key\) return;/);
  assert.match(c, /function shareKey\(x\)\{ return x\.share \|\| \(x\.u \? x\.u : 'from:' \+ x\.from\); \}/);
});

test('/hf/near reaches an invited person before their claim: the site vouches whose they are, the relay takes it', () => {
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  const r = fs.readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(w, /\["\/chat", "\/held", "\/connect", "\/mcp-key", "\/hf\/near", "\/self"\]\.includes\(t\.pathname\)/);
  assert.match(r, /const me = await ownerOf\(env, contact\)\.catch\(\(\) => null\) \|\| await vouchedHandle\(req, env\);/);
});

test('/hf/near: an invited author or attendee with no bot is named to the relay as p<id> / a<hex>, never as the browser sent it', () => {
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  assert.match(w, /"x-agent-invitee": null \}/);
  assert.match(w, /if \(!mine && t\.pathname === "\/hf\/near" && env\.AGENT_VOUCH_KEY\)/);
  assert.match(w, /"a" \+ String\(iv\.id\)\.slice\(4\)/);
});

test('entry push: an empty answer before the claim is asked again once the bot is theirs', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.match(i, /if \(!ppl\.length\) \{ if \(!asOwn\) \{ HFN = false; if \(OWN\) hfPush\(\); \} return; \}/);
  assert.match(i, /OWN = true; connLoad\(\); viewedLoad\(\); if \(typeof hfPush === 'function'\) hfPush\(\);/);
});

test('a hidden figure\'s ref (hf.…) is never shown as an @handle: Mutual rows, people rows, speaker lines', () => {
  const i = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  assert.match(i, /r\.handle && !r\.demo && !\/\^hf\\\.\/\.test\(r\.handle\) \? '@' \+ pcH\(r\.handle\)/);
  assert.match(i, /r\.handle && !\/\^hf\\\.\/\.test\(r\.handle\) \? '@' \+ r\.handle/);
  assert.match(i, /name && h && !\/\^hf\\\.\/\.test\(h\) \? ' <small>@'/);
});

test('Set instagent accepts the full site vouch and requires the actual session owner on a standalone site', async () => {
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  const r = fs.readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(w, /"\/hf\/near", "\/self"\]\.includes\(t\.pathname\)/);
  const f = r.slice(r.indexOf('async function publicSelf'), r.indexOf('async function publicSelf') + 1500);
  const owner = f.match(/const h = ([^;]+);/)?.[1];
  assert.ok(owner);
  const resolve = new Function('env', 'session', 'req', 'ownerOf', 'vouchedHandle', 'return (async () => (' + owner + '))()');
  const voucher = async () => 'vouched';
  assert.equal(await resolve({}, 'session', {}, async () => 'signed-in', voucher), 'signed-in');
  assert.equal(await resolve({}, 'session', {}, async () => null, voucher), 'vouched');
  const local = { INTERCONTEXT_NETWORK: 'off' };
  const rejectVouch = () => { throw new Error('Unexpected vouch'); };
  assert.equal(await resolve(local, 'session', {}, async () => 'signed-in', rejectVouch), 'signed-in');
  assert.equal(await resolve(local, 'session', {}, async () => null, rejectVouch), null);
  await assert.rejects(resolve(local, 'session', {}, async () => { throw new Error('unavailable'); }, rejectVouch), /unavailable/);
});

test('context: a pending file (no address) never breaks the Context step; a step that fails to draw never freezes Confirm', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  assert.match(c, /var pend = pendL\(\)\.filter\(function\(x\)\{ return !x\.u \|\| !srcs\.some\(/);
  assert.match(c, /KEYS\.map\(function\(k\)\{ try \{ return FN\[k\]\(\); \} catch \(err\)/);
});

test('in-app browsers (WeChat, DingTalk, Feishu): the shell height never rests on dvh or visualViewport alone, and inner lists scroll by touch', () => {
  const d = (f) => fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/' + f, import.meta.url), 'utf8');
  for (const f of ['index.html', 'context.css']) assert.doesNotMatch(d(f), /var\(--vvh,100dvh\)/);
  assert.match(d('index.html'), /Math\.round\(vv \? vv\.height : window\.innerHeight\)/);
  assert.match(d('context.html'), /Math\.round\(vv \? vv\.height : window\.innerHeight\)/);
  assert.match(d('index.html'), /\.log\{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;/);
});

test('settings page: a load failure inside the sheet shows in place (never the home page in the sheet) and is reported to /clog', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  const w = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  assert.match(c, /\.catch\(function\(err\)\{ clog\('load', err\); if \(IN\) \{/);
  assert.match(c, /window\.addEventListener\('error', function\(e\)\{ clog\('error'/);
  assert.match(w, /u\.pathname === "\/clog" && req\.method === "POST"/);
});

test('context links: read at once (box and site rows, Enter or leaving the field), each with its switch; the box opens without redrawing the page', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  assert.match(c, /if \(id === 'c-link' && linksAdd\(v\)\) \{ linkOpen = false;/);
  assert.match(c, /e\.target\.dataset\.site && e\.target\.value\.trim\(\)\) \{ var si = e\.target; setTimeout\(function\(\)\{ siteSay\(si\); \}, 0\); \}/);
  assert.match(c, /\(x\.u && !x\.file \? shareSw\(x\.u, 'agent'\) : ''\)/);
  assert.match(c, /function shareCarry\(\)/);
  assert.match(c, /app\.appendChild\(lh\.firstChild\); var li = document\.getElementById\('c-link'\); if \(li\) li\.focus\(\{ preventScroll: true \}\);/);
  const css = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.shwho\{[^}]*var\(--font-ui,inherit\)/);
});

test('context: who decides is a two-sided selector; their own phone is typed and kept (contact_add, origin self); connectors are tags + a link in the chat', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  const r = fs.readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const sh = fs.readFileSync(new URL('../../relink-relay/live/context/share.js', import.meta.url), 'utf8');
  assert.match(c, /selfCall\(\{ contact_add: \{ kind: k, value: v \}, share_list: true \}\)/);
  assert.match(r, /pa\.seedContacts\(\[\{ kind: b\.contact_add\.kind, value: b\.contact_add\.value\.trim\(\), origin: "self", status: "confirmed" \}\]\)/);
  assert.match(sh, /SEED_ORIGINS = \["invite", "crawl", "portal", "cv", "self"\]/);
  assert.match(c, /if \(MCPST\[k\] !== 'ok'\) \{ if \(MCPWANT\[k\]\) delete MCPWANT\[k\]; else MCPWANT\[k\] = 1;/);
  assert.doesNotMatch(c, /connIntro\(\) \+ mcpRows\(\)/);
});

test('neu.rip people get no "Done reading … Check how I introduce you" link: the node is in NO_REVIEW_NOTICE', () => {
  const w = fs.readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.match(w, /String\(this\.env\.NO_REVIEW_NOTICE \|\| ""\)\.split\(","\)[^\n]*includes\(String\(meta\.node \|\| ""\)\)\) \{ await this\.imNoticed\(done\); return; \}/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(fs.readFileSync(new URL('../../andbot-join/' + f, import.meta.url), 'utf8'), /NO_REVIEW_NOTICE = "neurips-2026"/);
});

test('context: one row per source however its address is written; one switch sets every relay source it stands for', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
  assert.match(c, /var skey = function\(u, label\)\{ var a = String\(u \|\| ''\)\.trim\(\)\.toLowerCase\(\)\.replace\(\/\^https\?:/);
  assert.match(c, /seen\[key\]\.share = seen\[key\]\.share \? seen\[key\]\.share \+ '\\n' \+ it\.key : it\.key;/);
  assert.match(c, /var o = \{\}; its\.forEach\(function\(x\)\{ o\[x\.key\] = sv; \}\);/);
  // shareItem reads the first of the joined keys
  const src = c.slice(c.indexOf('  function shareItem(key){'), c.indexOf('\n', c.indexOf('  function shareItem(key){')));
  const SHARE = { items: [{ key: 'S1', mode: 'ask' }, { key: 'S2', mode: 'ask' }] };
  const shareItem = new Function('SHARE', src + '; return shareItem;')(SHARE);
  assert.equal(shareItem('S1\nS2').key, 'S1');
});

test('the project page: Geist, a large title, chips shown not linked, a question box on Search (three questions, then the invitation)', () => {
  const o = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/official/index.html', import.meta.url), 'utf8');
  assert.match(o, /family=Geist/);
  assert.match(o, /body, body \*\{font-family:'Geist'/);
  assert.doesNotMatch(o, /<a data-ui="(?:messenger|agent|search|connector)"/);
  assert.match(o, /fetch\('https:\/\/search\.neu\.rip\/api\/visit-ask'/);
});
