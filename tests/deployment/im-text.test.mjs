import test from 'node:test';
import assert from 'node:assert/strict';
import { imMarkup, urlSpace, imParas, imLeft, textOfTurn } from '../../relink-relay/live/instant/text.js';
import { readPart, deckUrl, deckKey } from '../../relink-relay/live/instant/parts.js';

// The words of a turn as chat apps show them (instant/text.js) and what a part is (instant/parts.js), from the modules.
const PROGRAMME = /^\[\[img:\/(program\/(?:en|zh)|posters\/(?:en|zh))\/([a-z0-9-]{2,80}\.(?:jpg|png))\]\]\s*([\s\S]*)$/;
const programUrl = (m) => `https://pictures.fixture.test/${m[1]}/${m[2]}`;
const DECK = 'abcdef0123456789';

test('a part is words, a deck card, a photo or a programme picture', () => {
  assert.deepEqual(readPart(`  [[img:/api/d/${DECK}/c2.jpg]] In their own words `, PROGRAMME), { kind: 'deck', text: `[[img:/api/d/${DECK}/c2.jpg]] In their own words`, deck: DECK, card: 'c2', caption: 'In their own words' });
  assert.deepEqual(readPart('[[img:/api/p/0123456789abcdef.jpg]]', PROGRAMME), { kind: 'photo', text: '[[img:/api/p/0123456789abcdef.jpg]]', token: '0123456789abcdef', caption: '' });
  const p = readPart('[[img:/program/zh/opening-talk.jpg]] 开幕', PROGRAMME);
  assert.equal(p.kind, 'programme');
  assert.equal(p.caption, '开幕');
  assert.equal(programUrl(p.match), 'https://pictures.fixture.test/program/zh/opening-talk.jpg');
  // without the entry's pattern a programme marker is only words; a malformed marker is words too
  assert.equal(readPart('[[img:/program/zh/opening-talk.jpg]]').kind, 'text');
  assert.equal(readPart('[[img:/api/d/XYZ/c0.jpg]]', PROGRAMME).kind, 'text');
  assert.equal(readPart(null, PROGRAMME).text, '');
  assert.equal(deckUrl(DECK, 'c1'), `https://aie.and.bot/d/${DECK}/${DECK}-c1.jpg`);
  assert.equal(deckKey(DECK, 'c1'), `deckimg:${DECK}:c1:jpg`);
});

test('a turn as text: a deck becomes its caption and page once, a photo is left out, a programme picture its caption or address', () => {
  const parts = ['Two for you.', `[[img:/api/d/${DECK}/c0.jpg]] In their own words`, `[[img:/api/d/${DECK}/c1.jpg]]`, '[[img:/api/p/0123456789abcdef.jpg]] her photo', '[[img:/program/en/opening-talk.jpg]] Opening talk', '[[img:/posters/en/welcome.png]]'];
  assert.equal(textOfTurn(parts, '', PROGRAMME, programUrl), ['Two for you.', `In their own words https://aie.and.bot/d/${DECK}`, 'Opening talk', 'https://pictures.fixture.test/posters/en/welcome.png'].join('\n\n'));
  // what the reply says beyond its parts is added after them
  assert.equal(textOfTurn(['First.'], 'First.\n\nSecond.\n\n  Third.', PROGRAMME, programUrl), 'First.\n\nSecond.\n\nThird.');
});

test('a paragraph goes out unless a part already carried it', () => {
  assert.deepEqual(imParas('  one\n\n\ntwo  \n\n'), ['one', 'two']);
  assert.deepEqual(imLeft(['已送达给 Mira', '接通之后可以直接聊'], ['已送达给 Mira\n\n接通之后可以直接聊']), []);
  assert.deepEqual(imLeft(['@mira-test\nI build evaluation tools.'], ['I build evaluation tools.']), []);
});

test('markdown as LoopMessage\'s inline marks; a URL is kept apart from Chinese right after it', () => {
  assert.equal(imMarkup('## Plan\n**bold** and *it* and __under__ and `code *x*`\n> quoted'), '*Plan*\n*bold* and _it_ and *under* and `code *x*`\n▎ quoted');
  assert.equal(urlSpace('看 https://a.fixture.test/x还是这个'), '看 https://a.fixture.test/x 还是这个');
  assert.equal(urlSpace('https://a.fixture.test/x, then'), 'https://a.fixture.test/x, then');
});
