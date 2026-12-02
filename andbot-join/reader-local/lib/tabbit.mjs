// Tabbit access through the TabbitDance browser MCP (extension-based, no
// remote-debugging prompt). Spawns the stdio MCP server, keeps all tabs in one
// Session / tab group, and finalizes the Session (closing only our tabs) at the end.
import net from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = process.env.TABBITDANCE_PROJECT_ROOT;
const SESSION = "andbot-join-reader";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function portOpen(port, host = "127.0.0.1", ms = 2000) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(ms, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

function parseResult(res) {
  const txt = (res?.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
  let data = txt;
  try { data = JSON.parse(txt); } catch {}
  return { isError: !!res?.isError, data, text: txt };
}

export async function openTabbit({ log = () => {} } = {}) {
  if (!ROOT) return { available: false, reason: "Set TABBITDANCE_PROJECT_ROOT to use Tabbit" };
  if (!(await portOpen(8876))) return { available: false, reason: "tabbit not available (hub 8876 unreachable)" };
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ROOT + "/plugins/TabbitDance/scripts/mcp-server.mjs"],
    cwd: ROOT,
    env: {
      ...process.env,
      TABBITDANCE_PROJECT_ROOT: ROOT,
      TABBITDANCE_EXTENSION_DIR: ROOT + "/extension",
      TABBITDANCE_EXTENSION_PORT: "8875",
      TABBITDANCE_HUB_CONTROL_PORT: "8876",
      TABBITDANCE_WS_URL: "ws://localhost:8876",
      TABBITDANCE_AGENT_ID: "andbot-join-reader",
      LOG_LEVEL: "INFO",
      LOG_CONSOLE: "false",
    },
    stderr: "ignore",
  });
  const client = new Client({ name: "andbot-join-reader", version: "1.0.0" });
  try {
    await Promise.race([client.connect(transport), sleep(30000).then(() => { throw new Error("MCP connect timeout"); })]);
  } catch (e) {
    try { await client.close(); } catch {}
    return { available: false, reason: "tabbit not available (" + e.message + ")" };
  }
  const call = async (name, args = {}, timeoutMs = 90000) => {
    const res = await client.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs });
    return parseResult(res);
  };
  // Pre-flight: extension must be connected to the hub.
  const diag = await call("tabbit_browser_diagnose", {}).catch((e) => ({ isError: true, data: String(e) }));
  const conn = diag.data?.connections;
  if (diag.isError || !conn?.adapterToHub?.connected || !conn?.hubToExtension?.connected) {
    try { await client.close(); } catch {}
    return { available: false, reason: "tabbit not available (extension not connected)" };
  }
  let tabId = null;
  let finalized = false;
  const api = {
    available: true,
    call,
    // Open (first call) or navigate our single working tab to url.
    async goto(url, waitMs = 6000) {
      if (tabId == null) {
        const r = await call("tabbit_browser_session", { action: "new_tab", session: SESSION, url, group_title: "and.bot join reader" });
        if (r.isError) throw new Error("new_tab failed: " + r.text.slice(0, 300));
        tabId = r.data?.tabId ?? r.data?.tab?.id ?? r.data?.result?.tabId ?? null;
        log("tabbit: opened tab " + tabId);
      } else {
        const r = await call("tabbit_browser_navigate", { action: "goto", url, session: SESSION, timeout: 20000 });
        if (r.isError) log("tabbit: navigate warning " + r.text.slice(0, 200));
      }
      await sleep(waitMs);
    },
    async evaluate(expression, timeout = 15000) {
      let lastErr = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        const r = await call("tabbit_script_evaluate", { expression, session: SESSION, awaitPromise: true, timeout });
        const d = r.data;
        if (!r.isError && d && typeof d === "object" && d.ok !== false && "result" in d) return d.result;
        lastErr = (typeof d === "object" ? JSON.stringify(d.error || d).slice(0, 300) : String(r.text).slice(0, 300));
        await sleep(3000);
      }
      throw new Error("evaluate failed: " + lastErr);
    },
    async finalize() {
      if (finalized) return;
      finalized = true;
      try { await call("tabbit_browser_session", { action: "finalize", session: SESSION }); } catch (e) { log("tabbit: finalize error " + e.message); }
      try { await client.close(); } catch {}
    },
  };
  return api;
}
