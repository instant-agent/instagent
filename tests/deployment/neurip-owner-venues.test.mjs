// someone else's address: /me's owner says which site they attend (from their papers), so the film places their LoRA there (11-27)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const w = readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
test('visitor /me owner carries venues from reach.mine, only the three sites', () => {
  assert.match(w, /venues: \(Array\.isArray\(pr\.reach\?\.mine\) \? pr\.reach\.mine : \[\]\)\.filter\(\(x\) => \/\^\(Atlanta\|Paris\|Sydney\)\$\/\.test\(x\)\)\.join\(", "\)/);
});
