// Generate Wrangler configs for an installation using an existing LLM service.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const env = process.env;
const account = env.CLOUDFLARE_ACCOUNT_ID || "";
const kv = env.STANDALONE_KV_ID || "";
if (![account, kv].every(id => /^[a-f0-9]{32}$/.test(id))) {
  throw new Error("Set CLOUDFLARE_ACCOUNT_ID and STANDALONE_KV_ID to the installation's account and KV IDs");
}
function domain(value) {
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)) {
    throw new Error("SITE_DOMAIN and SERVICE_DOMAIN must be hosted DNS zone names");
  }
  return value;
}
const site = domain(env.SITE_DOMAIN || "");
const zone = domain(env.SITE_ZONE || site);
if (site !== zone && !site.endsWith("." + zone)) throw new Error("SITE_DOMAIN must belong to SITE_ZONE");
const services = domain(env.SERVICE_DOMAIN || site);
const prefix = env.STANDALONE_PREFIX || "standalone";
if (!/^[a-z][a-z0-9-]{0,40}$/.test(prefix)) throw new Error("Invalid STANDALONE_PREFIX");
const gateway = env.LLM_SERVICE?.trim();
if (!gateway) throw new Error("Set LLM_SERVICE to your model Worker name");
const bucket = env.STANDALONE_BUCKET || prefix + "-materials";
const out = join(root, ".artifacts/cloudflare", account, prefix);
const siteOrigin = "https://www." + site;
const joinOrigin = "https://lab." + services;
const relayOrigin = "https://relay." + services;
const addresses = { SITE_DOMAIN: site, HANDLE_DOMAIN: site, SERVICE_NAME: env.SERVICE_NAME || site, SITE_NAME: env.SITE_NAME || site, JOIN_ORIGIN: joinOrigin };
const assets = path => ({ directory: join(root, path), binding: "ASSETS", run_worker_first: true });
const service = (binding, name, entrypoint) => ({ binding, service: prefix + "-" + name, entrypoint });
const llm = { binding: "BIO_LLM", service: gateway, entrypoint: "LLM" };
const relay = service("RELAY", "relay"), onboard = service("JOIN", "join");
const rl = [{ binding: "RL", id: kv }];
const files = binding => [{ binding, bucket_name: bucket }];
const browser = { binding: "BROWSER" };
const ai = { binding: "AI" };
function durable(classes) {
  return {
    durable_objects: { bindings: Object.entries(classes).map(([name, class_name]) => ({ name, class_name })) },
    migrations: [{ tag: "v1", new_sqlite_classes: Object.values(classes) }],
  };
}
const custom = host => ({ pattern: host, custom_domain: true });
// When the site wildcard also covers a service host, route it to its own Worker.
const publicService = label => {
  const host = label + "." + services;
  return [custom(host), ...(services === site ? [{ pattern: host + "/*", zone_name: zone }] : [])];
};
function worker(name, main, config, vars, routes = []) {
  const base = {
    name: prefix + "-" + name, account_id: account, main: join(root, main),
    compatibility_date: "2026-06-18", compatibility_flags: ["nodejs_compat"],
    workers_dev: false, preview_urls: false,
    vars: { INTERCONTEXT_NETWORK: "off", LOG_ENV: "cloudflare", ...vars }, ...config,
  };
  const variants = { private: base };
  if (routes.length) variants.public = { ...base, routes };
  // First installation only. Register RPC entrypoints before wiring cyclic dependencies.
  if (name === "relay") variants.first = { ...base, services: [llm] };
  for (const [kind, value] of Object.entries(variants)) {
    const dir = join(out, kind, name);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(join(dir, "wrangler.json"), JSON.stringify({ ...value, main: relative(dir, value.main),
      ...(value.assets ? { assets: { ...value.assets, directory: relative(dir, value.assets.directory) } } : {}) }, null, 2) + "\n", { mode: 0o600 });
  }
}
worker("cards", "card-render/index.js", { kv_namespaces: rl, browser }, { PUBLIC_ORIGIN: siteOrigin });
worker("connect", "instagent-connect/worker.js", {
  ...durable({ VAULT: "Vault" }), r2_buckets: files("JOIN_FILES"), services: [service("HOOK", "relay", "AgendaHook")],
}, { SITE_DOMAIN: site, ORIGIN: "https://connect." + services, PUBLIC_ORIGIN: siteOrigin }, publicService("connect"));
worker("join", "andbot-join/worker.js", {
  ...durable({ DRAFT: "Draft" }), assets: assets("andbot-join/site"), services: [relay, llm],
  kv_namespaces: rl, r2_buckets: files("FILES"), browser, ai,
}, { ...addresses, CONFIRM_LIVE: "1", REVIEW_URL: siteOrigin + "/join/review" });
worker("relay", "relink-relay/live/index.js", {
  ...durable({ CONTACT: "ContactThread", PERSON: "PersonAgent", IDENTITY: "IdentityRegistry", RATE: "RateCount" }),
  kv_namespaces: rl, ai, services: [llm, onboard, service("CONNECT", "connect", "Connect"), service("RENDER", "cards", "Render")],
}, {
  ...addresses, SITE_ORIGIN: siteOrigin, RELAY_PUBLIC_URL: relayOrigin, WEB_ORIGIN: joinOrigin, ASSET_ORIGIN: siteOrigin,
  TEXT_MODEL: env.TEXT_MODEL || "deepseek/deepseek-v4.1-flash", PERSON_MODEL: env.PERSON_MODEL || env.TEXT_MODEL || "deepseek/deepseek-v4.1-flash",
  ...(env.SONNET_VIA ? { SONNET_VIA: env.SONNET_VIA } : {}),
  SHARE_JUDGE: env.SHARE_JUDGE === "off" ? "off" : "on",
  ...(env.SHARE_JUDGE_MODEL ? { SHARE_JUDGE_MODEL: env.SHARE_JUDGE_MODEL } : {}),
  HARNESS: "on", A2A_CONTEXT: "on", PERSON_LOG: env.PERSON_LOG === "on" ? "on" : "off", CARDS_DATA: "on", SCENE_PAGES: "on",
  SESSION_REC: env.SESSION_REC === "on" ? "on" : "off", RECORD_FULL: env.RECORD_FULL === "on" ? "on" : "off", DIR_SEED_EMPTY: "on",
}, publicService("relay"));
worker("lab", "relink-onepager/chat-site/worker.js", {
  assets: assets("relink-onepager/chat-site/site"), services: [relay, onboard],
}, addresses, publicService("lab"));
worker("site", "relink-onepager/neurips-site/worker.js", {
  assets: assets("relink-onepager/neurips-site/site"), services: [relay, onboard],
}, { ...addresses, PERSONAL_ORIGIN: relayOrigin }, [
  custom(site), custom("www." + site), { pattern: "*." + site + "/*", zone_name: zone },
]);
console.log(out);
