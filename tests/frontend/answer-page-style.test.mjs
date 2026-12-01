import test from 'node:test';
import assert from 'node:assert/strict';
import { deckPage, deckAccent, docPage } from '../../relink-relay/live/instant/card-pages.js';
const DECK_BASE = [["#e2e8db", "#6b8a5e"], ["#dee5ed", "#5b7a99"], ["#ede5d4", "#a07f4c"], ["#e6e0ed", "#7d6b9c"], ["#efdfd7", "#ad6a55"], ["#dbe8e5", "#4f8a85"], ["#eedfe4", "#a35d72"], ["#e5e3dc", "#7c776b"]];
const deck = {
  handle: 'alice', cards: [
    { point: '<A safe title>', html: '<div style="width:400px">Card one</div>' },
    { point: 'Second', html: '<div>Card two</div>', links: [{ label: 'Source', url: 'https://example.com' }] },
  ],
};

test('browser answer deck uses app chrome without changing the fixed card content or security policy', async () => {
  const response = deckPage(deck, 'abcdef1234');
  const html = await response.text();
  assert.match(html, /--page-bg:#f5f6f8/);
  assert.match(html, /prefers-color-scheme:dark/);
  assert.match(html, /prefers-reduced-motion:reduce/);
  assert.match(html, /max-width:1200px/);
  assert.match(html, /width:400px!important/);
  assert.match(html, /Card one/);
  assert.match(html, /&lt;A safe title&gt;/);
  assert.match(html, /href="https:\/\/example.com" target="_blank" rel="noopener noreferrer"/);
  const nonce = html.match(/<script nonce="([a-f0-9]{32})">/)[1];
  assert.ok(response.headers.get('content-security-policy').includes(`script-src 'nonce-${nonce}'`));
});

test('export deck omits browser style overrides and retains its 432px viewport and 400px canvas', async () => {
  const html = await deckPage(deck, 'abcdef1234', { render: true }).text();
  assert.doesNotMatch(html, /--page-bg|Browser chrome/);
  assert.match(html, /content="width=432"/);
  assert.match(html, /flex:0 0 400px/);
  assert.match(html, /border-radius:16px/);
  assert.doesNotMatch(html, /href="https:\/\/example.com"/);
});

test('document answer page shares readable app surfaces, responsive styles and its existing download/CSP', async () => {
  const response = docPage({ title: '<Document>', name: 'Alice', handle: 'alice', md: 'Rendered document body' }, 'abcdef1234');
  const html = await response.text();
  assert.match(html, /--paper:#f5f6f8;--card:#fff/);
  assert.match(html, /background:var\(--card\);border:1px solid var\(--rule\);border-radius:10px/);
  assert.match(html, /@media\(max-width:600px\)/);
  assert.match(html, /focus-visible/);
  assert.match(html, /&lt;Document&gt;/);
  assert.match(html, /<p>Rendered document body<\/p>/);
  assert.match(html, /href="\/md\/abcdef1234.md" download/);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'; style-src 'unsafe-inline'/);
});

test('every person card gets a colour: own colour first, else a base colour fixed by handle; a photo may replace only a base one', async () => {
  const people = { handle: '', cards: [
    { point: 'a', handle: 'roy', name: 'Roy', html: '<div>x</div>' },
    { point: 'b', handle: 'ailingteng', name: 'Ailing Teng', html: '<div>y</div>' },
    { point: 'c', handle: 'brand', name: 'Brand', accent: '#123456', html: '<div>z</div>' },
    { point: 'd', handle: 'blue', name: 'Blue', accent: '#0a84ff', html: '<div>w</div>' },
  ] };
  const html = await deckPage(people, 'abcdef1234', { render: true }).text();
  const styles = [...html.matchAll(/<section class="card[^"]*" data-i="(\d)" style="background:(#[0-9a-f]{6});--acc:(#[0-9a-f]{6})"( data-own)?>/g)];
  assert.equal(styles.length, 4);
  assert.notEqual(styles[0][2], '#f2efe8');
  assert.ok(DECK_BASE.some(([paper, dot]) => paper === styles[0][2] && dot === styles[0][3]), 'a handle-only card gets a muted base paper');
  assert.equal(styles[3][2], deckAccent({ handle: 'blue' }, {}).paper);
  assert.equal(styles[2][3], '#123456'); assert.equal(styles[2][4], ' data-own');
  assert.equal(styles[3][4], undefined, 'the default blue is no own colour');
  assert.equal(deckAccent({ handle: 'roy' }, {}).hex, deckAccent({ handle: 'Roy' }, {}).hex, 'same person, same colour');
  assert.equal(deckAccent({}, {}).hex, '');
  assert.match(html, /getImageData\(/);
  assert.match(html, /var\(--acc,#8f969b\)/);
});
