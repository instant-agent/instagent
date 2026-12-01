import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// one welcome (11-04, the user: "打招呼怎么感觉又被改出了两套啊？我们现在官方的不就是那个 Welcome to AIE Shanghai 吗"): the
// harness never greets or introduces itself after the event's welcome, and STATE says when one is on screen
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the harness is told never to introduce itself', () => {
  assert.match(src, /Never introduce yourself or list what you can do: the event's welcome does that/);
});

test('STATE says the welcome is on the web page, or was just sent on an app', () => {
  assert.match(src, /if \(ch === "web"\) lines\.push\(`The web page shows the event's welcome above the chat\$\{page\?\.welcome \? /);
  assert.match(src, /else if \(this\._welcomed\) lines\.push\("The event's welcome was sent to them just now/);
});

test('a greeting the old router answers gets the official welcome on AIE, not a second one', () => {
  assert.match(src, /const hello = W \? W\[zh \? "zh" : "en"\]\.head : OB\.joined\(/);
});

test('a greeting later on gets the same welcome as the first, through the welcome tool', () => {
  assert.match(src, /A message that is only a greeting \(hi, 你好, 在吗, in any language\), whenever it comes, gets the event's welcome again, the same as their first/);
  assert.match(src, /welcome \{which: "menu"\} and nothing of your own; only when STATE says the welcome was sent just now, with this message, say nothing/);
  // the tool's menu is the first message's welcome, per app
  assert.match(src, /return \{ show: k === "menu" \? \(C\.S\.ch === "web" \? "\[\[welcome\]\]" : this\.welcomeFor\(C\.S\.ch \|\| "web", zh, welcomeOf\(vc\)\)\)/);
  const page = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
  assert.match(page, /if \(String\(t\)\.trim\(\) === '\[\[welcome\]\]'\) return add\(welcomeCard\(\), 'msg in quick'\);/);
  assert.match(src, /const hi = this\.welcomeFor\(ch, zh, await this\.nodeWelcome\(\)\);/);
});
