// LOCAL ONLY. Opens the local stack in a throwaway headless Chrome profile (no user data), goes through /__local/login,
// and asks the page's own origin for /api/conn and /api/viewed with the cookie the browser kept. Proves the browser
// accepts the __Host- Secure session cookie on http://localhost. Usage: node scripts/neurip-local/browser-check.mjs [base]
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.argv[2] || "http://localhost:8797";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const dir = await mkdtemp(join(tmpdir(), "neurip-local-chrome-"));
const port = 9333;
const proc = spawn(chrome, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) { await sleep(200); targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => null); }
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send("Page.enable");
  await send("Page.navigate", { url: `${base}/__local/login` });
  await sleep(4000);
  const cookies = (await send("Network.getAllCookies")).result?.cookies || [];
  const out = {
    location: await evaluate("location.href"),
    cookie: cookies.filter((c) => c.name === "__Host-andbot_session").map((c) => ({ name: c.name, domain: c.domain, secure: c.secure, httpOnly: c.httpOnly })),
    session: await evaluate(`fetch('/api/identity/session', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-andbot-request': '1' }, body: '{}' }).then((r) => r.json()).then((j) => ({ ok: j.ok, handle: j.principal && j.principal.handle }))`),
    conn: await evaluate(`fetch('/api/conn', { credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-andbot-request': '1' } }).then(async (r) => { const j = await r.json(); return { status: r.status, badge: j.badge, items: (j.items || []).map((x) => x.dir + ':' + x.state + ':' + x.person.handle) }; })`),
    viewed: await evaluate(`fetch('/api/viewed', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-andbot-request': '1' }, body: '{}' }).then(async (r) => { const j = await r.json(); return { status: r.status, handles: (j.viewed || []).map((x) => x.handle) }; })`),
  };
  // the Mutual tab as drawn, when a path is given (SHOT=/tmp/mutual.png)
  if (process.env.SHOT) {
    await send("Emulation.setDeviceMetricsOverride", { width: 430, height: 1400, deviceScaleFactor: 1, mobile: true });
    await evaluate(`(document.querySelector('[data-tab="todo"]') || {}).click && document.querySelector('[data-tab="todo"]').click()`);
    await sleep(2500);
    out.mutualText = String(await evaluate("(document.querySelector('#todo') || document.body).innerText") || "").slice(0, 1500);
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(process.env.SHOT, Buffer.from(shot.result.data, "base64"));
    out.shot = process.env.SHOT;
  }
  console.log(JSON.stringify(out, null, 1));
  ws.close();
} finally {
  proc.kill();
  await sleep(500);
  await rm(dir, { recursive: true, force: true });
}
