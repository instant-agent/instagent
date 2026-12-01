import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-06, the user: "网页只给预览，匹配必须走 IM…网页可以去问问题，但没法做匹配"; and "他如果真要发，发过去也不是不行…发过去之后，
// 再建议他还是走 IM 就好，提醒他否则可能无法及时收到"; old users may still @ someone, the prompt says what to do
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const imNeedLine = new Function(`${cut('function imNeedLine(', '__name(imNeedLine, "imNeedLine");')}\nreturn imNeedLine;`)();

test('the line after a preview: here only a look, matching in a chat app, the code that joins their bot', () => {
  // at the event: the page's app buttons follow the line, a tap joins their bot (11-09)
  const t = imNeedLine(true, { kind: 'find', n: 6 }, 'ann', '', true);
  assert.match(t, /^网页上只能先看看（6 位）；推荐、互相认识、对方回你，都在聊天 App 里。/);
  assert.match(t, /点下面任一个 App 就接到你的 @ann 上/);
  assert.match(imNeedLine(true, { kind: 'find', n: 3 }, null, '', true), /点下面任一个 App，接着在那边聊。$/);
  // elsewhere: the code to send there; no bot yet, they just start there
  assert.match(imNeedLine(true, { kind: 'find', n: 6 }, 'ann', 'LABCD234', false), /发这个码：LABCD234（3 天内有效），就接到你的 @ann 上/);
  assert.match(imNeedLine(true, { kind: 'find', n: 3 }, null, '', false), /说一句话就行。$/);
});

test('the line after writing to someone from the web: it went, the answer comes only in a chat app', () => {
  const t = imNeedLine(true, { kind: 'reach', to: 'bob' }, 'ann', 'LABCD234', true);
  assert.match(t, /^已经发过去了。对方回你、你们接上，都只会发到聊天 App 里，不连上可能收不到。/);
  assert.match(imNeedLine(false, { kind: 'reach' }, 'ann', 'LX', false), /^Sent\. Their answer/);
});

test('wiring: a web chat with no chat app gets the preview (one sheet), and the line after the turn every time, ten minutes apart', () => {
  assert.match(src, /if \(web && !nrWeb && this\.env\.RENDER\?\.sheet && await this\.webOnly\(contact\)\) \{/);
  // the NeurIPS page (11-20): one picture per person, as iMessage, the way to an app still after them
  assert.match(src, /const nrWeb = web && await this\.ctx\.storage\.get\("node"\) === "neurips-2026";/);
  assert.match(src, /if \(nrWeb && await this\.webOnly\(contact\)\) this\._imNeed = \{ kind: "find", n: /);
  assert.match(src, /await push\(`\[\[img:\/api\/d\/\$\{id\}\/sheet0\.jpg\]\] /);
  // a request or a line to someone still goes (never refused), the way to a chat app follows
  assert.match(src, /if \(this\.webOnly && await this\.webOnly\(me\.contact \|\| ""\)\.catch\(\(\) => false\)\) this\._imNeed = \{ kind: "reach", to \};/);
  assert.match(src, /if \(Date\.now\(\) - last < 10 \* 6e4 \|\| h && await hasIm\(this\.env, h\)\) return null;/);
  // held cards shown on such a web chat bring the line too
  assert.match(src, /if \(held\.length && !me\?\.ch && await this\.webOnly\(contact\)\.catch\(\(\) => false\)\) this\._imNeed = \{ kind: "find", n: held\.length \};/);
});

test('the prompt says it for a web chat with no chat app: preview only, questions as usual, writing to someone goes, never refused', () => {
  const l = src.slice(src.indexOf('lines.push("This is a web chat with no chat app'), src.indexOf('lines.push(`Event: ${net}. Channel:'));
  assert.match(l, /Here matching is only a preview/);
  assert.match(l, /Questions about the event, the programme or a person are answered here as usual/);
  assert.match(l, /including @someone from an earlier day\), do it as usual; never refuse/);
});

test('the sheet picture is served and the web page shows it', () => {
  assert.match(page, /\\\/api\\\/d\\\/\[a-f0-9\]\{10,24\}\\\/\(\?:c\\d\+\|sheet\\d\)\\\.jpg/);
});
