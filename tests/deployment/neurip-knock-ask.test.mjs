import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const grab = (start, end) => { const i = page.indexOf(start); assert.ok(i > 0, start); return page.slice(i, page.indexOf(end, i) + end.length); };

// the box gets a short ask from the facet's label, never the card's source quote (11-24, junliang's taps put a whole
// paragraph of his own words in the box); the facet goes with the message as its own field
function chips(lang, facets) {
  const src = grab('var KQ = {', "return (lab + (q ? ' \\u2014 \\u201C' + q + '\\u201D' : '') + (from ? ' (' + from + ')' : '')).slice(0, 800);\n  }") + grab('function knocks(){', 'return out;\n  }');
  const L = (zh, en) => (lang === 'zh' ? zh : en), ME = { facets };
  return new Function('L', 'ME', `${src}; return knocks();`)(L, ME);
}

test('a Knock chip puts a short ask in the page language in the box, not the quote', () => {
  const quote = '我们的态度跟创业时一样，先把船开出去，哪怕是个破船，可以一边开一边修，重要的是先出发。';
  const facets = { intent: [{ zh: '企业上下文', en: 'Enterprise context', q: quote }], interest: [{ zh: '智能体数据', en: 'Agent-ready data', q: quote }], taste: [{ zh: '先出发再修船', en: 'Ship first, fix later', q: quote }] };
  for (const lang of ['zh', 'en']) {
    const out = chips(lang, facets);
    assert.equal(out.length, 3);
    for (const c of out) {
      assert.ok(!c.say.includes('破船'), c.say);
      assert.ok(c.say.length < 60, c.say);
      if (lang === 'en') assert.doesNotMatch(c.say, /[㐀-鿿]/, c.say);
      else assert.doesNotMatch(c.say, /anyone|Looking/, c.say);
    }
    assert.deepEqual(out.map((c) => c.facet), ['intent:0', 'interest:0', 'taste:0']);
    // the facet's own text goes with it for the relay's search, never into the box
    assert.equal(out[1].text, `智能体数据 / Agent-ready data \u2014 \u201C${quote}\u201D`);
  }
});

test("a facet's own ask goes first", () => {
  const out = chips('en', { interest: [{ zh: 'x', en: 'x', ask_en: 'Who else builds data for agents?', q: 'long quote', from: 'Jiemian interview' }] });
  assert.equal(out[0].say, 'Who else builds data for agents?');
  assert.equal(out[0].text, 'x \u2014 \u201Clong quote\u201D (Jiemian interview)');
});

test('the tapped facet is sent with the chat message and dropped when the box is cleared', () => {
  assert.match(page, /data-facet="' \+ esc\(x\.facet\) \+ '"/);
  assert.match(page, /node: NODE, facet: !quiet && KF \|\| undefined, facet_text: !quiet && KF && KT \|\| undefined \}/);
  assert.match(page, /if \(!q\.value\.trim\(\)\) \{ KF = null; KT = ''; \}/);
  assert.match(page, /knockTo\(kb\.dataset\.knock, kb\.dataset\.facet, kb\.dataset\.facetText\)/);
});
