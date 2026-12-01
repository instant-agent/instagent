import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rpcBindingArities } from '../../relink-relay/live/rpc-log-contracts.js';
const root = fileURLToPath(new URL('../../', import.meta.url));
const ts = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('typescript');
const targets = JSON.parse(readFileSync(resolve(root, 'scripts/cloudflare/targets.json'))).targets;

test('all deployed entrypoints and their imported modules use the shared logging boundary', () => {
  const seen = new Set(), violations = [];
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    function inspect(node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(ast) === 'console') violations.push(relative(root, file));
      ts.forEachChild(node, inspect);
    }
    if (!file.endsWith('/observability.js')) inspect(ast);
    for (const item of ts.preProcessFile(source, true, true).importedFiles) {
      if (!item.fileName.startsWith('.')) continue;
      const base = resolve(dirname(file), item.fileName);
      const child = [base, base + '.js', base + '.ts', base + '.mjs'].find(existsSync);
      if (child && /\.(js|ts|mjs)$/.test(child)) visit(child);
    }
  }
  for (const target of targets) {
    const file = resolve(root, target.config), config = readFileSync(file, 'utf8');
    const main = resolve(dirname(file), config.match(/^main\s*=\s*"([^"]+)"/m)[1]);
    assert.match(readFileSync(main, 'utf8'), /observeWorker\(/, target.name);
    assert.match(config, /LOG_ENV = "(?:production|staging)"/, target.name);
    visit(main);
  }
  visit(resolve(root, 'andbot-join/desk/server.mjs'));
  assert.deepEqual(violations, []);
  assert.ok(seen.size > 50);
});

test('RPC metadata padding agrees with actual receiver signatures', () => {
  const files = {
    CONTACT: ['relink-relay/live/index.js', null], HOOK: ['relink-relay/live/index.js', 'AgendaHook'],
    PERSON: ['relink-relay/live/context/person-agent.js', 'PersonAgent'],
    DRAFT: ['andbot-join/worker.js', 'Draft'], BIO_LLM: ['bio/worker/src/model-gateway.ts', 'LLM'],
    CONNECT: ['instagent-connect/connect-service.js', 'Connect'], VAULT: ['instagent-connect/vault.js', 'Vault'], RENDER: ['card-render/index.js', 'Render'],
  };
  for (const [binding, [file, name]] of Object.entries(files)) {
    const signatures = {};
    const read = (sourceFile, className) => {
      const ast = ts.createSourceFile(sourceFile, readFileSync(resolve(root, sourceFile), 'utf8'), ts.ScriptTarget.Latest, true);
      function scan(node) {
        if ((ts.isClassDeclaration(node) || ts.isClassExpression(node)) && (node.name?.text || null) === className) {
          for (const method of node.members) {
            if (ts.isMethodDeclaration(method) && method.parameters.at(-1)?.name?.getText(ast) === 'remoteLogContext') signatures[method.name.getText(ast)] = method.parameters.length - 1;
          }
        }
        ts.forEachChild(node, scan);
      }
      scan(ast);
    };
    read(file, name);
    if (binding === 'DRAFT') read('andbot-join/draft-state.js', 'ReliableDraft');
    assert.deepEqual(rpcBindingArities[binding], signatures, binding);
  }
  assert.deepEqual(rpcBindingArities.HOOK_STAGING, rpcBindingArities.HOOK);
});
