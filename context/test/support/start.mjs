#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const wrangler = fileURLToPath(new URL('../../../model-gateway/worker/node_modules/wrangler/bin/wrangler.js', import.meta.url));
if (!existsSync(wrangler)) {
  console.error('Missing the repository Wrangler installation at model-gateway/worker/node_modules/wrangler. Install its locked dependencies first.');
  process.exit(1);
}
const childEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
for (const key of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL', 'CLOUDFLARE_ACCOUNT_ID']) delete childEnv[key];
const child = spawn(process.execPath, [wrangler, 'dev', '--config', path.join(root, 'test/support/wrangler.local.jsonc'), '--local', '--ip', '127.0.0.1', '--port', process.env.JOIN_LOCAL_PORT || '8788', '--persist-to', path.join(root, '.wrangler/test-harness'), '--show-interactive-dev-session=false'], { cwd: root, env: childEnv, stdio: 'inherit' });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
