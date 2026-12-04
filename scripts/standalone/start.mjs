// Start the original Workers on loopback with isolated, persistent local storage.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { localDocuments } from "./documents.mjs";
import { startPublicFetch } from "./public-fetch.mjs";
import { DEFAULT_JOIN_ORIGIN } from "../../relink-relay/live/hosts.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const { MODEL_BASE_URL, MODEL_NAME, MODEL_API_KEY } = process.env;
const customModel = [MODEL_BASE_URL, MODEL_NAME, MODEL_API_KEY].some(value => value !== undefined);
if (customModel) {
  if (![MODEL_BASE_URL, MODEL_NAME, MODEL_API_KEY].every(value => value?.trim())) {
    throw new Error("Configure MODEL_BASE_URL, MODEL_NAME and MODEL_API_KEY together");
  }
  const url = URL.parse(MODEL_BASE_URL);
  if (!url || !(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) || url.username || url.password || url.search || url.hash) {
    throw new Error("MODEL_BASE_URL must be an HTTPS or loopback HTTP API base URL without credentials, query or fragment");
  }
}
const check = process.argv.includes("--check");
if (!check && !customModel && !process.env.DEEPSEEK_API_KEY?.trim() && !existsSync(join(root, ".env.bio"))) console.warn("Set DEEPSEEK_API_KEY in .env before building an agent (README, step 3).");
const state = check ? mkdtempSync(join(tmpdir(), "standalone-build-")) : join(root, ".artifacts/standalone");
const wrangler = join(root, "bio/worker/node_modules/wrangler/bin/wrangler.js");
const port = Number(process.env.PORT || 8884);
const origin = `http://localhost:${port}`;
const connectOrigin = `http://connect.localhost:${port}`;
const embedPort = Number(process.env.EMBED_PORT || 8885);
const documentPort = Number(process.env.DOCUMENT_PORT || 8886);
const listenPorts = [port, embedPort, documentPort];
if (!check && new Set(listenPorts).size !== listenPorts.length) throw new Error("The local services need different ports");
for (const listenPort of check ? [] : listenPorts) {
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(listenPort, "127.0.0.1", () => probe.close(resolve));
  });
}
const documentPython = process.env.DOCUMENT_PYTHON || join(state, "converter-env/bin/python");
const modelPath = process.env.EMBED_MODEL_PATH || join(root, ".artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf");
if (!check && !existsSync(modelPath)) throw new Error("Download the search model (README, step 2) or set EMBED_MODEL_PATH to the local Qwen3-Embedding-0.6B GGUF file");
mkdirSync(state, { recursive: true, mode: 0o700 });
function key(name, encoding = "hex") {
  if (check) return "";
  const path = join(state, name);
  try { writeFileSync(path, randomBytes(32).toString(encoding), { flag: "wx", mode: 0o600 }); }
  catch (err) { if (err.code !== "EEXIST") throw err; }
  return readFileSync(path, "utf8").trim();
}
const ops = key("ops"), claim = key("claim"), adopt = key("adopt");
const publicFetchKey = key("public-fetch");
const publicFetch = check ? { origin: "http://127.0.0.1:0" } : await startPublicFetch(publicFetchKey);
// INTERCONTEXT_NETWORK "off" is the join service's personal mode (the hosted service runs the same code).
const localVars = { INTERCONTEXT_NETWORK: "off", LOG_ENV: "local" };
// Joining the hosted network is optional: set NETWORK_JOIN_CODE (and NETWORK_ORIGIN for another network) in .env or the environment.
const network = process.env.NETWORK_JOIN_CODE ? { NETWORK_JOIN_CODE: process.env.NETWORK_JOIN_CODE, ...process.env.NETWORK_ORIGIN ? { NETWORK_ORIGIN: process.env.NETWORK_ORIGIN } : {} } : {};
const assets = dir => ({ directory: join(root, dir), binding: "ASSETS", run_worker_first: true });
const service = (binding, target, entrypoint) => ({ binding, service: "personal-" + target, entrypoint });
const relay = service("RELAY", "relay"), joinSvc = service("JOIN", "join"), llm = service("BIO_LLM", "bio", "LLM");
const rl = [{ binding: "RL", id: "00000000000000000000000000000001" }];
const files = binding => [{ binding, bucket_name: "personal-materials" }];
function durable(bindings) {
  return { durable_objects: { bindings: Object.entries(bindings).map(([name, class_name]) => ({ name, class_name })) },
    migrations: [{ tag: "v1", new_sqlite_classes: Object.values(bindings) }] };
}
const configs = [];
function worker(name, main, config, vars = {}, secrets = {}) {
  const path = join(state, name, "wrangler.json");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const data = { name: "personal-" + name, main: join(root, main), compatibility_date: "2026-06-18",
    compatibility_flags: ["nodejs_compat"], workers_dev: false, vars: { ...localVars, ...vars }, ...config };
  writeFileSync(path, JSON.stringify(data), { mode: 0o600 });
  configs.push(path);
  if (check) return;
  // Only the operator's file for this Worker is loaded. Keep local routing,
  // isolation and generated shared service credentials under the launcher's control.
  const privatePath = join(root, ".env." + name);
  const supplied = existsSync(privatePath) ? parseEnv(readFileSync(privatePath, "utf8")) : {};
  for (const field of Object.keys(supplied)) {
    if (field in data.vars || (field in secrets && secrets[field])) {
      throw new Error(`Reserved local binding in .env.${name}: ${field}`);
    }
  }
  // The local lab forwards its virtual HTTPS origin to the relay.
  const bindings = { ...(name === "relay" ? { JOIN_ORIGIN: DEFAULT_JOIN_ORIGIN } : {}), ...secrets, ...supplied };
  writeFileSync(join(dirname(path), ".dev.vars"), Object.entries(bindings).map(([k,v]) => k + "=" + JSON.stringify(v)).join("\n") + "\n", { mode: 0o600 });
}
worker("site", "relink-onepager/neurips-site/worker.js", {
  assets: assets("relink-onepager/neurips-site/site"),
  services: [relay, joinSvc, service("LOCAL_CHAT_SITE","lab"), service("CONNECT_HTTP","connect")]
}, { PERSONAL_ORIGIN: origin }, { OPS_KEY: ops });
worker("lab", "relink-onepager/chat-site/worker.js", {
  assets: assets("relink-onepager/chat-site/site"), services: [relay, joinSvc]
});
worker("relay", "relink-relay/live/index.js", {
  ...durable({ CONTACT: "ContactThread", PERSON: "PersonAgent", IDENTITY: "IdentityRegistry", RATE: "RateCount" }),
  kv_namespaces: rl, services: [joinSvc, llm, service("CONNECT","connect","Connect"), service("RENDER","cards","Render")]
}, { LOCAL_EMBEDDINGS_URL: `http://127.0.0.1:${embedPort}/v1/embeddings`, RELAY_PUBLIC_URL: origin, SELF_ORIGIN: origin,
  RELAY_ENV: "local", LOCAL_PUBLIC_FETCH_URL: publicFetch.origin,
  TEXT_MODEL: "deepseek/deepseek-v4.1-flash", PERSON_MODEL: "deepseek/deepseek-v4.1-flash",
  HARNESS: "on", A2A_CONTEXT: "on", PERSON_LOG: process.env.PERSON_LOG === "on" ? "on" : "off", CARDS_DATA: "on", SCENE_PAGES: "on", SESSION_REC: process.env.SESSION_REC === "on" ? "on" : "off",
  RECORD_FULL: process.env.RECORD_FULL === "on" ? "on" : "off", DIR_SEED_EMPTY: "on", ...network }, { OPS_KEY: ops, JOIN_CLAIM_KEY: claim, LOCAL_PUBLIC_FETCH_KEY: publicFetchKey, NETWORK_VAULT_KEY: key("network-vault", "base64") });
worker("join", "andbot-join/worker.js", {
  ...durable({ DRAFT: "Draft" }), assets: assets("andbot-join/site"), services: [relay, llm],
  kv_namespaces: rl, r2_buckets: files("FILES"), browser: { binding: "BROWSER", remote: false }
}, { CONFIRM_LIVE: "1", REVIEW_URL: origin + "/join/review",
  LOCAL_DOCUMENTS_URL: `http://127.0.0.1:${documentPort}`, LOCAL_PUBLIC_FETCH_URL: publicFetch.origin },
{ OPS_KEY: ops, CLAIM_KEY: claim, ADOPT_KEY: adopt, OPERATOR_KEY: key("operator"), LOCAL_DOCUMENTS_KEY: key("documents"), LOCAL_PUBLIC_FETCH_KEY: publicFetchKey });
worker("bio", "bio/worker/src/index.ts", { ...durable({ RATE: "RateCount", REP_GATE: "RepGate" }),
  d1_databases: [{ binding: "DB", database_name: "personal-bio", database_id: "00000000-0000-0000-0000-000000000001" }]
}, {
  LOCAL_PUBLIC_FETCH_URL: publicFetch.origin,
  ...(customModel ? { MODEL_PROVIDER: "openai-compatible", MODEL_BASE_URL, MODEL_NAME } : { MODEL_PROVIDER: "deepseek" })
}, {
  LOCAL_PUBLIC_FETCH_KEY: publicFetchKey,
  ...(customModel ? { MODEL_API_KEY } : { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY || "" })
});
worker("connect", "instagent-connect/worker.js", { ...durable({ VAULT: "Vault" }), r2_buckets: files("JOIN_FILES"),
  services: [service("HOOK","relay","AgendaHook")] }, { ORIGIN: connectOrigin, PUBLIC_ORIGIN: origin }, { VAULT_KEY: key("vault", "base64") });
worker("cards", "card-render/index.js", { kv_namespaces: rl, browser: { binding: "BROWSER", remote: false } }, { PUBLIC_ORIGIN: origin });

const generated = spawnSync(process.execPath, ["bio/worker/scripts/file-texts.mjs", "generate"], { cwd: root, stdio: "inherit" });
if (check) {
  let result = generated.status ?? 1;
  try {
    for (const config of result === 0 ? configs : []) {
      const cwd = dirname(config);
      const built = spawnSync(process.execPath, [wrangler, "deploy", "--dry-run", "--config", config, "--outdir", join(cwd, "bundle")], {
        cwd, env: { PATH: process.env.PATH, WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false", CI: "true" },
        stdio: "inherit", timeout: 120000,
      });
      if (built.error) throw built.error;
      if (built.status !== 0) { result = built.status ?? 1; break; }
    }
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
  process.exit(result);
}
if (generated.status !== 0) process.exit(1);
const children = [];
const documents = localDocuments(documentPython, key("documents"));
await new Promise((resolve, reject) => documents.once("error", reject).listen(documentPort, "127.0.0.1", resolve));
async function startDingTalk() {
  await fetch(new URL("/admin/dingtalk/start", origin), {
    method: "POST", headers: { "x-relay-key": ops }, redirect: "error",
    signal: AbortSignal.timeout(20000),
  }).then(response => response.body?.cancel()).catch(() => {
    // The local Worker may still be starting. The next tick retries.
  });
}
async function announceReady() {
  while (!ending) {
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(2000) });
      await response.body?.cancel();
      if (response.ok) { console.log("Open " + origin); return; }
    } catch { /* Wrangler is starting. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}
const dingTalkBootstrap = setTimeout(startDingTalk, 1000);
const dingTalkTimer = setInterval(startDingTalk, 30000);
let ending = false;
function stop(code) {
  if (ending) return;
  ending = true;
  clearTimeout(dingTalkBootstrap);
  clearInterval(dingTalkTimer);
  documents.close();
  publicFetch.close();
  for (const child of children) child.kill("SIGTERM");
  process.exitCode = code;
}
function run(cmd, args) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
  if (cmd === process.execPath) env.NODE_OPTIONS = [env.NODE_OPTIONS, "--require", JSON.stringify(join(root,"scripts/standalone/local-assets.cjs"))].filter(Boolean).join(" ");
  delete env.DEEPSEEK_API_KEY;
  delete env.MODEL_API_KEY;
  const child = spawn(cmd, args, { cwd: root, env, stdio: "inherit" });
  children.push(child);
  child.on("error", err => { console.error(cmd === "llama-server" && err.code === "ENOENT" ? "Install llama.cpp (README, step 1) to provide llama-server." : err.message); stop(1); });
  child.on("exit", code => stop(code ?? 1));
}
run("llama-server", ["-m", modelPath, "--embedding", "--pooling", "last", "--alias", "Qwen3-Embedding-0.6B",
  "--host", "127.0.0.1", "--port", String(embedPort), "-c", "8192", "-b", "4096", "-ub", "4096","--log-disable"]);
run(process.execPath, [wrangler, "dev", ...configs.flatMap(config => ["-c", config]),
  "--local","--ip","127.0.0.1","--port",String(port),"--inspector-port","0","--persist-to",join(state,"storage"),"--log-level","warn","--show-interactive-dev-session=false"]);
void announceReady();
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => stop(0));
