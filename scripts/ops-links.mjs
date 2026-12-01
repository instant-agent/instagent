#!/usr/bin/env node
// The links that open the two ops pages (relay.and.bot/ops/pulse, /ops/send), from the relay's ops key on this machine
// (~/.config/relink/ops_key; --staging: ops_key_staging and the test environment's relay). Each page has its own token
// (index.js opsToken): the feed's link only reads, the send page's link reaches people. Keep them like the key.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

export async function opsToken(key, scope) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`ops-page:${scope}`)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 32);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const staging = process.argv.includes('--staging');
  const key = readFileSync(`${homedir()}/.config/relink/${staging ? 'ops_key_staging' : 'ops_key'}`, 'utf8').trim();
  const base = staging ? 'https://relink-relay-staging.luckily-app.workers.dev' : 'https://relay.and.bot';
  console.log(`实时面板（只能看）: ${base}/ops/pulse#t=${await opsToken(key, 'view')}`);
  console.log(`信息发布（能发消息）: ${base}/ops/send#t=${await opsToken(key, 'send')}`);
  console.log(`每个人的上下文（含真名）: ${base}/ops/context#t=${await opsToken(key, 'context')}`);
  console.log(`neu.rip 实时面板（只能看）: https://instagent.network/dashboard#t=${await opsToken(key, 'neurips')}`);
  console.log(`复盘报告: ${base}/ops/report#t=${await opsToken(key, 'report')}`);
}
