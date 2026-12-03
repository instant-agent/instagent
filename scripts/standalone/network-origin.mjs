import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { publicHttpUrl } from '../../relink-relay/live/public-fetch.js';

export function bindNetworkOrigin(directory, secret, rawOrigin, token) {
  if (!rawOrigin || !token) return null;
  try {
    const url = publicHttpUrl(rawOrigin, { httpsOnly: true, defaultPort: true });
    if (url.href !== `${url.origin}/` || ![url.origin, url.href].includes(rawOrigin)) return null;
    const digest = (purpose, value) => createHmac('sha256', secret).update(purpose).update('\0').update(value).digest();
    const expected = digest('origin', url.origin);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const path = join(directory, digest('token', token).toString('hex'));
    try { writeFileSync(path, expected, { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code !== 'EEXIST') return null; }
    const stored = readFileSync(path);
    return stored.length === expected.length && timingSafeEqual(stored, expected) ? { origin: url.origin, token } : null;
  } catch { return null; }
}
