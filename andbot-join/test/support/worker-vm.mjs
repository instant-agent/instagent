// The older Draft unit fixtures supply in-memory Cloudflare bindings via a VM. Load the
// same material reader that the Worker imports; replace its external requests in the fixture.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as reader from '../../material-reader.js';
import * as noteLang from '../../note-lang.js';
import * as contactOwnerModule from '../../contact-owner.js';
import { siteNameEn } from '../../sites.js';
import * as hosts from '../../hosts.js';
import * as brand from '../../site/join/brand.mjs';

const source = readFileSync(new URL('../../worker.js', import.meta.url), 'utf8')
  .replace(/^(?:import .*|export \{.*\} from .*);\n/gm, '')
  .replace('export default observeWorker(', 'const worker = observeWorker(')
  .replace('export default {', 'const worker = {')
  .replace(/^export /gm, '');

export function loadJoinWorker(context, bindings) {
  // A fixture that exercises real reading supplies a mocked transport (reader-quality.test.mjs).
  context.readLink ??= async () => { throw new Error('Material-reader transport not supplied for this fixture'); };
  for (const [key, value] of Object.entries(reader)) {
    if (!(key in context)) context[key] = value;
  }
  // the notes in two languages (note-lang.js), which draft-state.js and worker.js both use; the review page's brand
  // the relay's word on who owns a chat contact (contact-owner.js), which draft-state.js and worker.js both use
  for (const [key, value] of Object.entries({ ...noteLang, ...contactOwnerModule, ...hosts, siteNameEn, ...brand })) {
    if (!(key in context)) context[key] = value;
  }
  return vm.runInContext(`(() => { ${source}; return ${bindings}; })()`, context);
}
