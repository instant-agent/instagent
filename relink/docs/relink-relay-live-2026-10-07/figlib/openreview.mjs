// Download NeurIPS papers that exist only on OpenReview, through the user's own Tabbit (TabbitDance MCP, no
// remote-debugging prompt). OpenReview asks automated clients for a verification; in a real browser it passes as
// for any visitor, and if it shows a check, the user completes it in Tabbit. Only our tab is closed at the end.
// usage: node openreview.mjs <handle<TAB>openreview id file> <out dir>
import fs from "node:fs";
import path from "node:path";
const SDK = "/Users/YI/Desktop/claude/public/relink-onepager/.eval/social-refresh/node_modules/@modelcontextprotocol/sdk/dist/esm/client";
const { Client } = await import(`${SDK}/index.js`);
const { StdioClientTransport } = await import(`${SDK}/stdio.js`);
const ROOT = "/Users/YI/Desktop/claude/tabbit-dance", SESSION = "relink-figlib-openreview";
const [list, OUT] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = fs.readFileSync(list, "utf8").trim().split("\n").map((l) => l.split("\t")).filter((r) => r[1] && !fs.existsSync(path.join(OUT, `${r[0]}.pdf`)));
const transport = new StdioClientTransport({ command: process.execPath, args: [ROOT + "/plugins/TabbitDance/scripts/mcp-server.mjs"], cwd: ROOT, stderr: "ignore",
  env: { ...process.env, TABBITDANCE_PROJECT_ROOT: ROOT, TABBITDANCE_EXTENSION_DIR: ROOT + "/extension", TABBITDANCE_EXTENSION_PORT: "8875", TABBITDANCE_HUB_CONTROL_PORT: "8876", TABBITDANCE_WS_URL: "ws://localhost:8876", TABBITDANCE_AGENT_ID: SESSION, LOG_LEVEL: "INFO", LOG_CONSOLE: "false" } });
const client = new Client({ name: SESSION, version: "1.0.0" });
console.log("connecting to TabbitDance…");
await client.connect(transport);
console.log("connected");
const call = async (name, args = {}, timeout = 90000) => { const r = await client.callTool({ name, arguments: args }, undefined, { timeout }); const t = (r.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n"); let d = t; try { d = JSON.parse(t); } catch {} return { isError: !!r.isError, data: d, text: t }; };
const ev = async (expression, timeout = 60000) => { const r = await call("tabbit_script_evaluate", { expression, session: SESSION, awaitPromise: true, timeout }, timeout + 10000); if (r.isError || r.data?.ok === false) throw new Error(String(r.text).slice(0, 300)); return r.data?.result; };
const diag = await call("tabbit_browser_diagnose", {}, 30000);
console.log("diagnose:", JSON.stringify(diag.data?.connections || diag.text).slice(0, 300));
if (!diag.data?.connections?.hubToExtension?.connected) { console.log("Tabbit extension not connected"); process.exit(1); }
let opened = false;
try {
  const first = rows[0];
  if (!first) { console.log("nothing to do"); process.exit(0); }
  const r = await call("tabbit_browser_session", { action: "new_tab", session: SESSION, url: `https://openreview.net/forum?id=${first[1]}`, group_title: "relink figures" });
  if (r.isError) throw new Error("new_tab: " + r.text.slice(0, 200));
  opened = true;
  console.log("tab:", r.text.slice(0, 200));
  const nv = await call("tabbit_browser_navigate", { action: "goto", url: `https://openreview.net/forum?id=${first[1]}`, session: SESSION, timeout: 30000 }, 60000);
  console.log("goto:", nv.text.slice(0, 160));
  await sleep(8000);
  // wait while OpenReview shows its check (the user completes it in Tabbit if it asks for anything)
  for (let t = 0; t < 120; t++) {
    const st = await ev(`({ title: document.title, url: location.href, challenge: /challenge/i.test(location.href) || /verif|challenge|just a moment/i.test(document.title) })`).catch((e) => ({ challenge: true, error: e.message.slice(0, 160) }));
    if (t % 6 === 0) console.log("state:", JSON.stringify(st).slice(0, 220));
    if (!st.challenge) { console.log("openreview ready:", st.title.slice(0, 80)); break; }
    if (t === 0) console.log("OpenReview is showing a check in Tabbit; waiting for it to pass (complete it there if it asks)…");
    await sleep(5000);
  }
  for (const [h, id] of rows) {
    const meta = await ev(`(async () => { const r = await fetch("/pdf?id=${id}", { credentials: "include" }); const ct = r.headers.get("content-type") || ""; if (!r.ok || !/pdf/i.test(ct)) return { ok: false, status: r.status, ct }; const b = new Uint8Array(await r.arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); window.__relinkPdf = btoa(s); return { ok: true, bytes: b.length, n: window.__relinkPdf.length }; })()`, 90000).catch((e) => ({ ok: false, error: e.message }));
    if (!meta?.ok) { console.log(h, id, "failed", JSON.stringify(meta).slice(0, 200)); await sleep(3000); continue; }
    let b64 = "";
    for (let k = 0; k < meta.n; k += 700000) b64 += await ev(`window.__relinkPdf.slice(${k}, ${k + 700000})`);
    await ev(`(delete window.__relinkPdf, true)`).catch(() => {});
    const buf = Buffer.from(b64, "base64");
    if (buf.slice(0, 4).toString() !== "%PDF" || buf.length !== meta.bytes) { console.log(h, id, "bad pdf", buf.length, meta.bytes); continue; }
    fs.writeFileSync(path.join(OUT, `${h}.pdf`), buf);
    console.log(h, id, "saved", buf.length);
    await sleep(3000);
  }
} finally {
  if (opened) await call("tabbit_browser_session", { action: "finalize", session: SESSION }).catch(() => {});
  await client.close().catch(() => {});
}
