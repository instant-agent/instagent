import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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

test("a visitor gets the scene page, with what it draws and nothing of the owner's", async () => {
  const R = relay("prod", { profiles: { annsc: prof() } });
  const env = { RELAY: R, ASSETS };
  const res = await get("http://annsc.localhost/", "", env);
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
    const env = { RELAY: relay("prod", { profiles: { [h]: p } }), ASSETS };
    const html = await (await get(`http://${h}.localhost/`, "", env)).text();
    assert.match(html, /SPA/, h);
    assert.equal(data(html), null, h);
    const api = await worker.fetch(new Request(`http://${h}.localhost/api/scene`), env, { waitUntil() {} });
    assert.equal(api.status, 404, h);
  }
});

test('the owner gets their home with the scene intro', async () => {
  const R2 = relay("prod", { profiles: { ownsd: prof() }, whoami: "ownsd" });
  const bySession = await (await get("http://ownsd.localhost/", "__Host-andbot_session=abc", { RELAY: R2, ASSETS })).text();
  assert.match(bySession, /intro\.js/);
});

test("an owner's session on their own address is a visitor on anyone else's, and their cookies never go with the question", async () => {
  const R = relay("prod", { profiles: { bobvis: prof({ name: "Bob" }) }, whoami: "annown" });
  const env = { RELAY: R, ASSETS, BRIDGE_KEY: "bk", AGENT_VOUCH_KEY: "vk" };
  const ck = "__Host-andbot_session=abc";
  assert.match(await (await get("http://bobvis.localhost/", ck, env)).text(), /VISIT/);
  const res = await worker.fetch(new Request("http://bobvis.localhost/api/visit", { method: "POST", headers: { cookie: ck, origin: "http://bobvis.localhost", accept: "application/x-ndjson", "content-type": "application/json", "cf-connecting-ip": "5.5.5.5", "x-agent-handle": "annown", "x-invite-key": "forged" }, body: JSON.stringify({ q: "hi" }) }), env, { waitUntil() {} });
  assert.equal(res.status, 200);
  const call = R.calls.at(-1);
  assert.equal(call.path, "/a/bobvis/visit");
  // (the trace headers are the logging's own, observability.js)
  assert.deepEqual(Object.keys(call.headers).filter((k) => !k.startsWith("x-intercontext-")).sort(), ["accept", "cf-connecting-ip", "content-type"]);
  assert.equal(call.body, JSON.stringify({ q: "hi" }));
});

test("the dialog exists only on a person's address, only from that address's own pages", async () => {
  const env = { RELAY: relay("prod", { profiles: { origsc: prof() } }), ASSETS };
  const post = (host, headers = {}) => worker.fetch(new Request(`http://${host}/api/visit`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: '{"q":"hi"}' }), env, { waitUntil() {} });
  assert.equal((await post("localhost")).status, 404);
  assert.equal((await post("origsc.localhost", { origin: "http://evil.example" })).status, 403);
  assert.equal((await worker.fetch(new Request("http://origsc.localhost/api/visit"), env, { waitUntil() {} })).status, 405);
  assert.equal((await worker.fetch(new Request("http://origsc.localhost/api/visit", { method: "POST", body: "x".repeat(9000) }), env, { waitUntil() {} })).status, 413);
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
  const res = await worker.fetch(new Request('http://shaoxuan.localhost/?x=1'), env, { waitUntil() {} });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'http://qsx.localhost/?x=1');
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

test('context: a step that fails to draw never freezes Confirm', () => {
  const c = fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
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
  assert.match(c, /selfCall\(\{ contact_add: \{ kind: k, value: v \}, share_list: true \}\)/);
  assert.match(c, /if \(MCPST\[k\] !== 'ok'\) \{ if \(MCPWANT\[k\]\) delete MCPWANT\[k\]; else MCPWANT\[k\] = 1;/);
  assert.doesNotMatch(c, /connIntro\(\) \+ mcpRows\(\)/);
});


test('homepage link previews describe the personal site at its local address', async () => {
  const response = await worker.fetch(new Request('http://localhost:8884/'), {
    ASSETS: { fetch: async () => new Response('<html><head></head><body></body></html>') },
  }, { waitUntil() {} });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /property="og:title" content="Personal Agent"/);
  assert.ok(html.includes('content="Chat with your personal agent and manage your materials."'));
  assert.ok(html.includes('property="og:url" content="http://localhost:8884/"'));
});
