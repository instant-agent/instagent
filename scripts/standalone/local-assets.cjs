// Miniflare bundled with Wrangler 4.100 registers all Workers' asset disks
// as "assets:storage". Their manifests are separate but read the first disk.
// Scope the disk to its owning Worker, as Miniflare does for its manifest.
// Applied only in this local Wrangler process, with no change to installed files.
const { registerHooks } = require("node:module");
const { fileURLToPath } = require("node:url");
const { readFileSync } = require("node:fs");
registerHooks({
  load(url, context, next) {
    if (!url.endsWith("/miniflare/dist/src/index.js")) return next(url, context);
    const source = readFileSync(fileURLToPath(url), "utf8");
    const original = 'const storageServiceName = `${ASSETS_PLUGIN_NAME}:storage`;';
    if (!source.includes(original)) return next(url, context);
    return { shortCircuit: true, format: "commonjs", source: source.replace(original,
      'const storageServiceName = `${ASSETS_PLUGIN_NAME}:storage:${options.assets.workerName}`;') };
  }
});
