// Node module hook: cloudflare:workers resolves to the stand-in beside this file (registered by person-agent-harness.mjs).
export async function resolve(specifier, context, next) {
  if (['cloudflare:workers', 'cloudflare:email'].includes(specifier)) return { url: new URL('./workers-stub.mjs', import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
}
