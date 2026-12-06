import test from 'node:test';
import assert from 'node:assert/strict';
import { keepPics, PICS_MAX } from '../pics.js';
import { pagePictures } from '../page-pictures.js';

// every bot gets at least an avatar: any picture on their pages counts, their own home page included
const jpeg = (n) => btoa(String.fromCharCode(0xff, 0xd8, ...new Array(n).fill(7)));
test('keepPics: JPEGs only, at most eight, the profile photo marked, each under the draft in R2', async () => {
  const put = [];
  const files = { put: async (key, bytes, o) => put.push({ key, n: bytes.length, type: o.httpMetadata.contentType }) };
  const pics = [{ jpg: jpeg(3000), avatar: true, alt: 'Alice', w: 400, h: 400 }, { jpg: btoa('not a jpeg at all'.repeat(200)) }, { jpg: jpeg(100) }, ...Array.from({ length: 10 }, () => ({ jpg: jpeg(5000), w: 800, h: 600 }))];
  const out = await keepPics(files, 'drafts/d1/pics/i1-v1', pics);
  assert.equal(out[0].avatar, true); assert.equal(out[0].key, 'drafts/d1/pics/i1-v1-0.jpg'); assert.equal(out[0].alt, 'Alice');
  assert.ok(out.length <= PICS_MAX && out.length === put.length);
  assert.ok(put.every((x) => x.type === 'image/jpeg'));
  assert.ok(!out.some((x) => x.key.endsWith('-1.jpg') || x.key.endsWith('-2.jpg')), 'not a JPEG, or too small: left out');
});
test('pagePictures: what the page marks is screenshotted, the profile photo first; a broken one is skipped', async () => {
  const shots = { 0: jpeg(4000), 1: jpeg(6000), 2: null };
  const page = {
    evaluate: async (fn, sel) => (typeof sel === 'string' ? [{ i: 0, avatar: true, alt: 'me', w: 200, h: 200 }, { i: 1, avatar: false, alt: 'talk', w: 900, h: 600 }, { i: 2, avatar: false, alt: '', w: 300, h: 300 }] : null),
    $: async (q) => { const i = Number(q.match(/"(\d+)"/)[1]); return { screenshot: async () => { if (!shots[i]) throw new Error('detached'); return shots[i]; } }; },
  };
  const pics = await pagePictures(page, 'linkedin');
  assert.deepEqual(pics.map((p) => [p.avatar, p.alt]), [[true, 'me'], [false, 'talk']]);
});

// a home page's PNG is kept and a large profile photo is sized down for the relay
const png = (n) => btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, ...new Array(n).fill(7)));
test('keepPics: a homepage PNG is kept under its own type, a PNG claimed as a JPEG is not', async () => {
  const put = [];
  const files = { put: async (key, bytes, o) => put.push({ key, type: o.httpMetadata.contentType }) };
  const out = await keepPics(files, 'drafts/d1/pics/i2-v1', [{ data: png(4000), mime: 'image/png', alt: 'portrait', avatar: true, src: 'https://me.dev/me.png' }, { jpg: png(4000) }, { data: png(4000), mime: 'image/svg+xml' }]);
  assert.deepEqual(out.map((x) => [x.key, x.mime, x.avatar, x.src]), [['drafts/d1/pics/i2-v1-0.png', 'image/png', true, 'https://me.dev/me.png']]);
  assert.deepEqual(put.map((x) => x.type), ['image/png']);
});
test('pagePictures: a profile photo over 190 KB is made smaller in the page; when the page will not draw it, it stays as it was', async () => {
  const big = btoa('\xff\xd8' + '\x07'.repeat(300000)), small = jpeg(5000), fitted = [];
  const page = (draws) => ({
    evaluate: async (fn, arg) => (typeof arg === 'string' ? [{ i: 0, avatar: true, alt: 'me', w: 800, h: 800 }, { i: 1, avatar: false, alt: 'talk', w: 900, h: 600 }] : arg && arg.b64 ? (fitted.push(arg.side), draws ? { jpg: small, w: 400, h: 400 } : null) : null),
    $: async (q) => ({ screenshot: async () => (q.includes('"0"') ? big : small) }),
  });
  let pics = await pagePictures(page(true), 'linkedin');
  assert.equal(pics[0].jpg, small); assert.equal(pics[1].jpg, small); assert.deepEqual(fitted, [400]);
  pics = await pagePictures(page(false), 'linkedin');
  assert.equal(pics[0].jpg, big);
});
