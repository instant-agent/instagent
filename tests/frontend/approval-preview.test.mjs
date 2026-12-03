import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const escStart = html.indexOf('  var esc =');
const markdownStart = html.indexOf('  function linkText(');
const markdownEnd = html.indexOf('  // a picture from the relay', markdownStart);
const escapeFunction = html.slice(escStart, html.indexOf('\n', escStart));
const markdown = html.slice(markdownStart, markdownEnd);
const context = vm.createContext({ L: (_zh, en) => en, SITE: 'example.invalid', location: { host: 'www.example.invalid' } });
vm.runInContext(escapeFunction + '\n' + markdown, context);

test('approval details keep whitespace and full URLs as escaped text', () => {
  const url = 'https://example.invalid/a/very/long/action/path/that/must/remain/visible';
  const body = '  {\n    "action": "' + url + '",\n\n    "text": "<img> & **bold**"\n  }';
  const fence = String.fromCharCode(96).repeat(3);
  const input = ['**Review the action**', '', fence + 'json', body, fence, '', '[Help](https://help.example.invalid/)'].join('\n');
  const result = context.md(input);
  assert.match(result, /^<p><b>Review the action<\/b><\/p>/);
  const quoted = result.match(/<pre><code>([\s\S]*?)<\/code><\/pre>/)?.[1];
  assert.equal(quoted, body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  assert.match(result, /<a href="https:\/\/help\.example\.invalid\/"/);
});
