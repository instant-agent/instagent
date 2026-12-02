import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from '../../bio/worker/node_modules/typescript/lib/typescript.js';
import { RULES } from '../../relink-onepager/neurips-site/site/ui-map.js';

const site = new URL('../../relink-onepager/neurips-site/site/', import.meta.url);
const source = (name) => readFileSync(new URL(name, site), 'utf8');
const dataAttribute = /^data-[a-z][a-z0-9-]*$/;
const selectorAttributes = (selector) => Array.from(
  selector.matchAll(/\[\s*(data-[a-z][a-z0-9-]*)(?=\s*(?:[~|^$*]?=|\]))/g),
  ([, attribute]) => attribute,
);

const IGNORED = {
  'index.html': {
    'data-cat': 'Retired category selector. Mutual currently renders data-mcat.',
    'data-city': 'Container metadata for the city grid and retired map buttons.',
    'data-dql': 'Display label for the time preset already covered by data-dq.',
    'data-facet-text': 'Private topic text on the Knock control, which is covered by data-knock.',
    'data-fol': 'Only the obsolete person and group variants of Vibe generated it.',
    'data-full': 'Full-resolution image source used by the image controls.',
    'data-fullagenda': 'Retired agenda button. Active agenda entry points use data-quick.',
    'data-gid': 'Target ID for the Go and Ignore controls covered by data-ginvact.',
    'data-ginv': 'Only the unused gPickHtml renders this old invite control.',
    'data-ginvnow': 'Old immediate-invite container has no producer.',
    'data-ginvq': 'Invitation container hidden after Ignore. Actions use data-ginvact.',
    'data-glet': 'The join approval control is in a disabled render branch.',
    'data-gmf': 'Retired gathering selection control has no producer.',
    'data-gskip': 'The join skip control is in a disabled render branch.',
    'data-gsz': 'Retired size buttons. Active controls use data-gszr and data-dsz.',
    'data-jump': 'Retired jump control has no producer.',
    'data-locsend': 'Retired location trigger. Active buttons use data-locfor.',
    'data-going': 'Only the unused townSettings renders this old attendance control.',
    'data-name': 'Private person name attached to already registered actions.',
    'data-note': 'Private note payload attached to data-mact.',
    'data-notme': 'Retired verification button has no producer.',
    'data-ok': 'Retired verification button has no producer.',
    'data-pcknock': 'Retired viewer button. Knock now submits data-pcform.',
    'data-pclater': 'Retired viewer button has no producer.',
    'data-pcsay': 'Retired viewer button. Say now submits data-pcform.',
    'data-pcundo': 'Retired viewer button has no producer.',
    'data-table': 'Retired Table button has no producer.',
    'data-tid': 'Local thread message ID attached to data-tretry.',
    'data-title': 'Display title used to compose messages for already registered actions.',
    'data-vopen': 'Retired city expansion control has no producer.',
    'data-want': 'Private name on the Meet button already covered by data-nid.',
  },
  'context.html': {
    'data-addopen': 'Retired Add control. Active link picker uses data-add-link.',
    'data-connmore': 'Only the unused connHtml renders this old expansion button.',
    'data-mcpclose': 'The legacy MCP overlay has no active opener.',
    'data-mcpsheet': 'Container of the legacy MCP overlay with no active opener.',
    'data-yes': 'Decision field on the controls selected by data-cdec, data-cconf and data-shreq.',
    'data-mixed': 'State flag on the share selector selected by data-share; the click is context.share_mode_toggle.',
  },
};

function syntax(name, javascript) {
  return ts.createSourceFile(name, javascript, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text;
  }
}

function clickedAttributes(name, html) {
  const attributes = new Set();
  let dispatchers = 0;
  for (const [, javascript] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    walk(syntax(name, javascript), (listener) => {
      if (!ts.isCallExpression(listener) || memberName(listener.expression) !== 'addEventListener') return;
      const [event, callback] = listener.arguments;
      if (!event || !ts.isStringLiteralLike(event) || event.text !== 'click' || !callback
        || (!ts.isFunctionExpression(callback) && !ts.isArrowFunction(callback))) return;
      dispatchers++;
      walk(callback.body, (node) => {
        if (ts.isCallExpression(node)) {
          const method = memberName(node.expression);
          const [argument] = node.arguments;
          if (argument && ts.isStringLiteralLike(argument)) {
            if (method === 'closest' || method === 'matches') {
              for (const attribute of selectorAttributes(argument.text)) attributes.add(attribute);
            } else if ((method === 'hasAttribute' || method === 'getAttribute') && dataAttribute.test(argument.text)) {
              attributes.add(argument.text);
            }
          }
        }
        if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && memberName(node.expression) === 'dataset') {
          const key = memberName(node);
          if (key) attributes.add('data-' + key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()));
        }
      });
    });
  }
  assert.ok(dispatchers > 0, `No inline click handlers found in ${name}`);
  return attributes;
}

test('delegated neu.rip click attributes are registered or documented', () => {
  const covered = new Set(RULES.flatMap(({ sel }) => sel ? selectorAttributes(sel) : []));
  const unmapped = [];
  for (const [name, ignored] of Object.entries(IGNORED)) {
    const attributes = clickedAttributes(name, source(name));
    for (const attribute of attributes) {
      if (!covered.has(attribute) && !Object.hasOwn(ignored, attribute)) unmapped.push(`${name}: ${attribute}`);
    }
    for (const [attribute, reason] of Object.entries(ignored)) {
      assert.ok(attributes.has(attribute), `${name}: ${attribute} is no longer used by a click handler`);
      assert.ok(reason.trim(), `${name}: explain why ${attribute} is ignored`);
    }
  }
  assert.deepEqual(unmapped.sort(), [], 'Add each new clickable attribute to ui-map.js or explain why it is ignored');
});

test('all four neu.rip pages identify themselves and load the collector as a module', () => {
  const pages = { 'index.html': 'home', 'context.html': 'context', 'scenes/visit.html': 'visit', 'official/index.html': 'official' };
  for (const [filename, page] of Object.entries(pages)) {
    const html = source(filename);
    const root = /<html\b[^>]*>/i.exec(html)?.[0] ?? '';
    assert.match(root, new RegExp(`\\bdata-ui-page=["']${page}["']`), filename);
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>/gi), ([tag]) => tag);
    const collectors = scripts.filter((tag) => /\bsrc=["']\/ui\.js["']/.test(tag));
    assert.equal(collectors.length, 1, filename);
    assert.match(collectors[0], /\btype=["']module["']/, filename);
  }
});

test('official link groups have registered keys and complete markup coverage', () => {
  // since 12-01 the chips are shown, not links, and the input bar is a question box (a form): only the footer is a link group
  const groups = { footer: 1 };
  const tags = Array.from(source('official/index.html').matchAll(/<a\b[^>]*>/gi), ([tag]) => tag);
  const instrumented = tags.filter((tag) => /\bdata-ui=/.test(tag));
  // every link but the mail address (sent as ui.unmapped, structure only) belongs to a group, however many the page has
  assert.deepEqual(tags.filter((tag) => !/\bdata-ui=/.test(tag) && !/href="mailto:/.test(tag)), []);
  assert.equal(instrumented.length, Object.values(groups).reduce((a, b) => a + b, 0));
  for (const [group, count] of Object.entries(groups)) {
    assert.ok(RULES.some(({ sel, keep }) => sel === `a[data-ui="${group}"]` && keep?.k === 'data-k'), group);
    const links = instrumented.filter((tag) => tag.includes(`data-ui="${group}"`));
    assert.equal(links.length, count, group);
    const keys = links.map((tag) => /\bdata-k="([a-z0-9_-]+)"/.exec(tag)?.[1]);
    assert.ok(keys.every(Boolean), `${group} has a missing or invalid data-k`);
    assert.equal(new Set(keys).size, count, `${group} has duplicate keys`);
  }
});

test('the collector avoids text, full links and interaction cancellation', () => {
  const javascript = source('ui.js');
  const forbidden = /\b(?:textContent|innerText|preventDefault|stopPropagation|stopImmediatePropagation)\b/;
  assert.equal(forbidden.exec(javascript)?.[0], undefined, 'The collector may not read text or cancel events');
  const ast = syntax('ui.js', javascript);
  walk(ast, (node) => {
    const member = memberName(node);
    if (member === 'value' || member === 'valueAsNumber') {
      let enclosing = node.parent;
      while (enclosing && !ts.isFunctionLike(enclosing)) enclosing = enclosing.parent;
      assert.equal(enclosing?.name?.text, 'rangeValue', 'Only rangeValue may access an element value');
    }
    assert.notEqual(member, 'href', 'The collector may access hostname only');
    if (ts.isCallExpression(node) && memberName(node.expression) === 'getAttribute') {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) assert.doesNotMatch(argument.text, /^(?:href|value)$/i);
    }
  });
});
