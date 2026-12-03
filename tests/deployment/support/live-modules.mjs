// Import a deployed Relay module in Node: cloudflare:workers (imported by worker-runtime.js and the Durable Object
// modules) resolves to the stand-in beside this file. Register once, then import dynamically:
//   const { presetHeld } = await live('context/presets.js');
import * as nodeModule from 'node:module';

const stub = new URL('./workers-stub.mjs', import.meta.url).href;
if (!globalThis.__liveHooks) {
  globalThis.__liveHooks = true;
  if (nodeModule.registerHooks) nodeModule.registerHooks({ resolve: (specifier, context, next) => (['cloudflare:workers', 'cloudflare:email'].includes(specifier) ? { url: stub, shortCircuit: true } : next(specifier, context)) });
  else nodeModule.register('./workers-hooks.mjs', import.meta.url);
}
export const live = (path) => import(new URL(`../../../relink-relay/live/${path}`, import.meta.url).href);
