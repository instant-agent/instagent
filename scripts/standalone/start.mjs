// Start the original Workers on loopback with isolated, persistent local storage.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { startReader } from "./reader.mjs";
import { localDocuments } from "./documents.mjs";
import { startPublicFetch } from "./public-fetch.mjs";
import { bindNetworkOrigin } from "./network-origin.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const fixtureModel = process.argv.includes("--fixture-model");
const { MODEL_BASE_URL, MODEL_NAME, MODEL_API_KEY } = process.env;
const customModel = [MODEL_BASE_URL, MODEL_NAME, MODEL_API_KEY].some(value => value !== undefined);
if (fixtureModel && (customModel || process.env.DEEPSEEK_API_KEY || process.env.INTERCONTEXT_NETWORK_ACCESS_TOKEN)) {
  throw new Error("The local fixture model cannot be used with real model or Network credentials");
}
if (customModel) {
  if (![MODEL_BASE_URL, MODEL_NAME, MODEL_API_KEY].every(value => value?.trim())) {
    throw new Error("Configure MODEL_BASE_URL, MODEL_NAME and MODEL_API_KEY together");
  }
  const url = URL.parse(MODEL_BASE_URL);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("MODEL_BASE_URL must be an HTTPS API base URL without credentials, query or fragment");
  }
}
const state = join(root, ".artifacts/standalone");
const port = Number(process.env.PORT || 8884);
const origin = `http://localhost:${port}`;
const connectOrigin = `http://connect.localhost:${port}`;
const embedPort = Number(process.env.EMBED_PORT || 8885);
const documentPort = Number(process.env.DOCUMENT_PORT || 8886);
const listenPorts = [port, embedPort, documentPort];
if (new Set(listenPorts).size !== listenPorts.length) throw new Error("The local services need different ports");
for (const listenPort of listenPorts) {
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(listenPort, "127.0.0.1", () => probe.close(resolve));
  });
}
const documentPython = process.env.DOCUMENT_PYTHON || join(state, "converter-env/bin/python");
const modelPath = process.env.EMBED_MODEL_PATH || join(root, ".artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf");
if (!existsSync(modelPath)) throw new Error("Set EMBED_MODEL_PATH to the local Qwen3-Embedding-0.6B GGUF file");
mkdirSync(state, { recursive: true, mode: 0o700 });
function key(name, encoding = "hex") {
  const path = join(state, name);
  try { writeFileSync(path, randomBytes(32).toString(encoding), { flag: "wx", mode: 0o600 }); }
  catch (err) { if (err.code !== "EEXIST") throw err; }
  return readFileSync(path, "utf8").trim();
}
const ops = key("ops"), claim = key("claim"), adopt = key("adopt");
const publicFetchKey = key("public-fetch");
const publicFetch = await startPublicFetch(publicFetchKey);
const localVars = { INTERCONTEXT_NETWORK: "off", LOG_ENV: "local" };
const network = bindNetworkOrigin(join(state, "network-origins"), key("network-origin"),
  process.env.INTERCONTEXT_NETWORK_ORIGIN, process.env.INTERCONTEXT_NETWORK_ACCESS_TOKEN);
delete process.env.INTERCONTEXT_NETWORK_ORIGIN;
delete process.env.INTERCONTEXT_NETWORK_ACCESS_TOKEN;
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
  // Only the operator's file for this Worker is loaded. Keep local routing,
  // isolation and generated shared service credentials under the launcher's control.
  const privatePath = join(root, ".env." + name);
  const supplied = existsSync(privatePath) ? parseEnv(readFileSync(privatePath, "utf8")) : {};
  for (const field of Object.keys(supplied)) {
    if (field.startsWith("INTERCONTEXT_NETWORK_") || field in data.vars || (field in secrets && secrets[field])) {
      throw new Error(`Reserved local binding in .env.${name}: ${field}`);
    }
  }
  const bindings = { ...secrets, ...supplied };
  writeFileSync(join(dirname(path), ".dev.vars"), Object.entries(bindings).map(([k,v]) => k + "=" + JSON.stringify(v)).join("\n") + "\n", { mode: 0o600 });
  configs.push("-c", path);
}
worker("site", "relink-onepager/neurips-site/worker.js", {
  assets: assets("relink-onepager/neurips-site/site"),
  services: [relay, joinSvc, service("LOCAL_CHAT_SITE","lab"), service("CONNECT_HTTP","connect")]
}, { RELAY_PUBLIC_URL: origin, PERSONAL_SITE_DOMAIN: "neu.rip", PERSONAL_HANDLE_DOMAIN: "and.bot" }, {});
worker("lab", "relink-onepager/chat-site/worker.js", {
  assets: assets("relink-onepager/chat-site/site"), services: [relay, joinSvc]
});
worker("relay", "relink-relay/live/index.js", {
  ...durable({ CONTACT: "ContactThread", PERSON: "PersonAgent", IDENTITY: "IdentityRegistry", RATE: "RateCount" }),
  kv_namespaces: rl, services: [joinSvc, llm, service("CONNECT","connect","Connect"), service("RENDER","cards","Render")]
}, { LOCAL_EMBEDDINGS_URL: `http://127.0.0.1:${embedPort}/v1/embeddings`, RELAY_PUBLIC_URL: origin, SELF_ORIGIN: origin,
  RELAY_ENV: "local", LOCAL_PUBLIC_FETCH_URL: publicFetch.origin,
  TEXT_MODEL: "deepseek/deepseek-v4.1-flash", PERSON_MODEL: "deepseek/deepseek-v4.1-flash",
  HARNESS: "on", A2A_CONTEXT: "on", PERSON_LOG: "on", CARDS_DATA: "on", SCENE_PAGES: "on", SESSION_REC: "on",
  RECORD_FULL: "on", DIR_SEED_EMPTY: "on" }, { OPS_KEY: ops, JOIN_CLAIM_KEY: claim, LOCAL_PUBLIC_FETCH_KEY: publicFetchKey,
  INTERCONTEXT_NETWORK_ORIGIN: network?.origin || "", INTERCONTEXT_NETWORK_ACCESS_TOKEN: network?.token || "" });
worker("join", "andbot-join/worker.js", {
  ...durable({ DRAFT: "Draft" }), assets: assets("andbot-join/site"), services: [relay, llm],
  kv_namespaces: rl, r2_buckets: files("FILES"), browser: { binding: "BROWSER", remote: false }
}, { CONFIRM_LIVE: "1", REVIEW_URL: origin + "/join/review", CRAWL_PLATFORMS: "homepage,github,bluesky,huggingface",
  LOCAL_DOCUMENTS_URL: `http://127.0.0.1:${documentPort}`, LOCAL_PUBLIC_FETCH_URL: publicFetch.origin },
{ OPS_KEY: ops, CLAIM_KEY: claim, ADOPT_KEY: adopt, READER_KEY: key("reader"), LOCAL_DOCUMENTS_KEY: key("documents"), LOCAL_PUBLIC_FETCH_KEY: publicFetchKey });
if (fixtureModel) worker("bio", "tests/standalone/browser-model.mjs", {});
else worker("bio", "bio/worker/src/index.ts", { ...durable({ RATE: "RateCount", REP_GATE: "RepGate" }),
  d1_databases: [{ binding: "DB", database_name: "personal-bio", database_id: "00000000-0000-0000-0000-000000000001" }]
}, customModel ? { MODEL_PROVIDER: "openai-compatible", MODEL_BASE_URL, MODEL_NAME, LOCAL_PUBLIC_FETCH_URL: publicFetch.origin } : { MODEL_PROVIDER: "deepseek", LOCAL_PUBLIC_FETCH_URL: publicFetch.origin },
customModel ? { MODEL_API_KEY, LOCAL_PUBLIC_FETCH_KEY: publicFetchKey } : { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY || "", LOCAL_PUBLIC_FETCH_KEY: publicFetchKey });
worker("connect", "instagent-connect/worker.js", { ...durable({ VAULT: "Vault" }), r2_buckets: files("JOIN_FILES"),
  services: [service("HOOK","relay","AgendaHook")] }, { ORIGIN: connectOrigin, PUBLIC_ORIGIN: origin }, { VAULT_KEY: key("vault", "base64") });
worker("cards", "card-render/index.js", { kv_namespaces: rl, browser: { binding: "BROWSER", remote: false } }, { PUBLIC_ORIGIN: origin });

const generated = spawnSync(process.execPath, ["bio/worker/scripts/file-texts.mjs", "generate"], { cwd: root, stdio: "inherit" });
if (generated.status !== 0) process.exit(1);
const children = [];
const documents = localDocuments(documentPython, key("documents"));
await new Promise((resolve, reject) => documents.once("error", reject).listen(documentPort, "127.0.0.1", resolve));
const stopReader = startReader(origin, key("reader"));
async function startDingTalk() {
  await fetch(new URL("/admin/dingtalk/start", origin), {
    method: "POST", headers: { "x-relay-key": ops }, redirect: "error",
    signal: AbortSignal.timeout(20000),
  }).then(response => response.body?.cancel()).catch(() => {
    // The local Worker may still be starting. The next tick retries.
  });
}
const dingTalkBootstrap = setTimeout(startDingTalk, 1000);
const dingTalkTimer = setInterval(startDingTalk, 30000);
let ending = false;
function stop(code) {
  if (ending) return;
  ending = true;
  clearTimeout(dingTalkBootstrap);
  clearInterval(dingTalkTimer);
  stopReader();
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
  child.on("error", err => { console.error(err.message); stop(1); });
  child.on("exit", code => stop(code ?? 1));
}
run("llama-server", ["-m", modelPath, "--embedding", "--pooling", "last", "--alias", "Qwen3-Embedding-0.6B",
  "--host", "127.0.0.1", "--port", String(embedPort), "-c", "8192", "-b", "4096", "-ub", "4096","--log-disable"]);
run(process.execPath, [join(root,"bio/worker/node_modules/wrangler/bin/wrangler.js"),"dev", ...configs,
  "--local","--ip","127.0.0.1","--port",String(port),"--inspector-port","0","--persist-to",join(state,"storage"),"--log-level","warn","--show-interactive-dev-session=false"]);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => stop(0));
