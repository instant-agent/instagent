import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wantedPage, WANTED_SHOW } from '../../relink-relay/live/wanted.js';

// The page of someone many want to meet (11-05, the user: preset speakers first, "每个人都有一个链接和一个码"; three
// cards, the rest a tap away; 同意 / 不同意 on each; one common IM to bind below; 同意 connects at once).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const S = (n, extra = {}) => ({ key: `p${n}`, name: `Person ${n}`, handle: `p${n}`, aff: 'Acme', text: `What p${n} does`, how: ['card'], state: 'wait', ...extra });
const D = (seekers, zh = true) => ({ zh, code: 'S7GX4JJ3', sp: { name: 'Joey Wang', org: 'Harvey', photo: 'https://aie.and.bot/program/heads/joey-wang.jpg' }, seekers, wechat: 'https://work.weixin.qq.com/kfid/x' });

test('three cards shown, the rest behind one tap', () => {
  const h = wantedPage(D([1, 2, 3, 4, 5].map((n) => S(n))));
  assert.equal(WANTED_SHOW, 3);
  assert.equal((h.match(/class="pc"/g) || []).length, 3);
  assert.equal((h.match(/class="pc later"/g) || []).length, 2);
  assert.match(h, /还有 2 位想认识你 · 展开/);
  assert.match(h, /5 位参会者想认识你/);
  assert.doesNotMatch(wantedPage(D([1, 2].map((n) => S(n)))), /id="more"/);
});

test('each card: 同意 / 不同意 while waiting, the result once answered, contact once connected', () => {
  const h = wantedPage(D([S(1), S(2, { state: 'open', contact: 'wx: p2' }), S(3, { state: 'declined' })]));
  assert.equal((h.match(/data-a="yes">同意</g) || []).length, 1);
  assert.equal((h.match(/data-a="no">不同意</g) || []).length, 1);
  assert.match(h, /class="st ok">已接通/);
  assert.match(h, /class="st">已拒绝/);
  assert.match(h, /联系方式: wx: p2/);
  // the declined ones are not counted as wanting
  assert.match(h, /2 位参会者想认识你/);
});

test('one common IM below, with the code; the web stays', () => {
  const h = wantedPage(D([S(1)]));
  assert.match(h, /选一个常用 IM 接收他们的消息/);
  assert.match(h, /打开后发送这个码：<b>S7GX4JJ3<\/b>/);
  assert.match(h, /href="https:\/\/aie\.and\.bot\/s\/S7GX4JJ3"/);
  assert.match(h, /data-ch="whatsapp"/);
  assert.match(h, /不绑也能在这个网页里收/);
  const en = wantedPage(D([S(1)], false));
  assert.match(en, /1 person at AIE Shanghai wants to meet you/);
  assert.match(en, />Accept</);
  assert.doesNotMatch(en, /同意/);
  // what someone wrote is never markup
  assert.doesNotMatch(wantedPage(D([S(1, { name: '<img src=x onerror=1>' })])), /<img src=x/);
});

test('a table\'s text: each sentence to the one it names first; the speaker\'s own language first', () => {
  const f = new Function('__name', `${cut('function wantedFirstNamed(', '__name(wantedFirstNamed')}\nreturn wantedFirstNamed;`)(() => {});
  const ms = [{ h: 'lily', name: 'Lily' }, { h: 'stephen', name: 'Stephen' }];
  assert.equal(f('Lily is an HRBP who wants to meet Stephen.', ms), 'lily');
  assert.equal(f('Stephen sells data; Lily can learn from him.', ms), 'stephen');
  assert.equal(f('Nobody here.', ms), null);
  assert.match(cut('async function wantedGet(', '__name(wantedGet'), /w\.rec\.zh != null \? !!w\.rec\.zh :/);
});

test('同意 connects at once, a card yes without a request made one first; 不同意 is silent', () => {
  const a = cut('async function wantedAnswer(', '__name(wantedAnswer');
  assert.match(a, /if \(!\(c\?\.state === "knock" && c\.from === s\.key\)\) \{\s*const r = await pair\.connKnock\(s\.key, w\.sp,/);
  assert.match(a, /await pair\.connSet\(w\.sp, "accept"\)/);
  assert.match(a, /connPush\(env, s\.key, line/);
  assert.match(a, /connCardSend\(env, \{ pk: w\.sp/);
  const no = a.slice(a.indexOf('if (b.a === "no")'), a.indexOf('if (!(c?.state'));
  assert.match(no, /connSet\(w\.sp, "decline"\)/);
  assert.doesNotMatch(no, /connPush/);
  const sk = cut('async function wantedSeekersRead(', '__name(wantedSeekersRead');
  // never a test contact, never themselves; a chat copy by its contact
  assert.match(sk, /pk === sp \|\| isSim\(pk, x\.name\) \|\| \/\^c:web-sim\\d\/\.test\(pk\)/);
  // one entry per person by handle or key, never by name (the queue, 11-05)
  assert.match(sk, /const key = o\.handle \|\| w\.handle \|\| o\.pk;/);
  assert.match(sk, /roomc:\$\{m\.h\}/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"wanted\.js"/);
});

// (11-05, the user: "它不是一个单独的页面，还是现在这里面的一个页面，只是加了一个后缀"; "这个 code 不应该再有了吧，跳过去就应该
// 直接把这些东西带上"; "三位参会者给你留言，想认识你")
test('the chat page with their code: the hello names how many, the cards and the apps follow, no code to type', () => {
  const html = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
  assert.match(html, /var WANTED = !!ROLE && \/\[\?&\]m/);
  assert.match(html, /if \(WANTED\) wantedStart\(\);\s*else if \(ROLE\) ask\(ROLE, true\);/);
  // nothing in front of the cards; the line on them follows the page's language
  assert.match(html, /if \(!WANTED\) add\(welcomeCard\(\), 'msg in quick'\)/);
  assert.match(html, /first \+ '，欢迎来到 AI 上海！', first \+ ', welcome to AI Engineer Shanghai!'/);
  assert.match(html, /L\('现场有 ' \+ n \+ ' 位参会者给你留言，想认识你。'/);
  assert.doesNotMatch(html, /Try again'\)|再点一次/);
  assert.match(html, /apiFetch\('\/d\/m\/' \+ encodeURIComponent\(ROLE\) \+ '\.json'\)/);
  assert.match(html, /选一个 app 接进去，在那里选想认识谁，选好就接通/);
  // only to look at: no 同意 / 不同意 on the page (11-05, the user: "大家只能看")
  assert.doesNotMatch(html, /data-wa="yes"/);
  // the old page goes to the chat page
  // "<CODE> M": known from the link, nothing to confirm, the hello says how many left a note
  assert.match(src, /match\(\/\^\(\[A-Za-z0-9-\]\{4,16\}\)\(\\s\+\[MP\]\)\?\$\/i\)/);
  // opening the link changes nothing: no role, no claim on the web (11-05, the user: "只要她没有真的跳到 IM 里面去")
  assert.match(src, /if \(cm\?\.\[2\]\) \{\s*const wp = await wantedHello/);
  assert.doesNotMatch(src, /put\("role", \{ \.\.\.r, done: true, wanted: cm\[1\]/);
  assert.match(cut('async function wantedHello(', '__name(wantedHello'), /位参会者给你留言，想认识你/);
});

test('coming in by the link makes the bot theirs, and the app they move to takes it over with what is still open', () => {
  const c = cut('async wantedClaim(', 'async handOver(');
  // never over another bot of this contact, never a retired one
  assert.match(c, /if \(!n\) return \{ conflict: cur, want: w\.sp \};/);
  assert.match(c, /handleStatus/);
  // a card yes gets a request on file; ownership, reach, no longer preset
  assert.match(c, /pair\.connKnock\(s\.key, w\.sp,/);
  assert.match(c, /env\.RL\.put\(`owner:\$\{String\(contact\)\.toLowerCase\(\)\}`, w\.sp\)/);
  assert.match(c, /await ownerBind\(env, w\.sp, contact, this, \{ always: true \}\);/);
  assert.match(c, /delete pres\[w\.sp\]/);
  // the web page shows the cards; an app gets them as request cards
  // in the app one line: who is connected (their @), then who still waits; no card each
  assert.match(c, /if \(\/\^web-s\/\.test\(contact\)\) return \{ sp: w\.sp, open: open\.length, line: "" \}/);
  assert.match(c, /put\("wanted:after", \{ code, at: Date\.now\(\) \}\)/);
  assert.match(cut('async function wantedSummary(', '__name(wantedSummary'), /现场有 \$\{wait\.length\} 位参会者给你留言，想认识你。/);
  // the cards come after the line, as the app shows cards; on WeChat once they write
  const wc = cut('async wantedCards(', 'async handOver(');
  assert.match(wc, /rebundle\(env, matchDeps\(env\), w\.node, w\.sp, contact, zh, prefs, 16, true\)/);
  assert.match(wc, /me\?\.ch === "wxkf" && me\.chat && await wxkfLeft\(env, me\.chat\) < 2\) return \{ later: true \}/);
  assert.match(wc, /s\.how\.includes\("card"\)\) continue;/);
  assert.match(src, /if \(await this\.ctx\.storage\.get\("wanted:after"\)\) await this\.wantedCards\(contact\)/);
  assert.match(src, /ho\.wanted \? "\\n\\n" \+ ho\.wanted/);
  assert.match(src, /if \(\(ho\?\.took \|\| ho\?\.wanted \|\| linked\) && m\.event\.welcome_code\)/);
  const h = cut('async handOver(', 'async wxHold(');
  assert.match(h, /const wc = from\?\.role\?\.wanted \|\| \(h\.role && await this\.env\.RL\.get\(`wanted:\$\{h\.role\}`\)/);
  assert.match(h, /this\.wantedClaim\(contact, wc\)/);
  // WhatsApp and iMessage carry their code in the opt-in line
  assert.match(src, /await this\.env\.RL\.get\(`wanted:\$\{tok\}`\) \? await wantedHello\(/);
});

test('the operator previews without claiming: "<CODE> P" says hello and keeps nothing', () => {

  assert.match(src, /layer: "wanted-preview"/);
  assert.match(src, /&& !cm\?\.\[2\]\) \{\s*await this\.joinNode\(code\.node, "code", null, "", true\)/);
  const html = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
  // a preview sends nothing to the chat; the cards come at once, beside the code
  assert.match(html, /if \(PREVIEW\) return;\s*session\(\)/);
  assert.match(html, /wantedShow\(\)\.then\(function\(\)\{ wait\.remove\(\); \}/);
  assert.match(html, /if \(kept\.length && !WANTED\)/);
  assert.match(src, /wanted:seek:\$\{sp\}`;[\s\S]{0,300}expirationTtl: 600 \}\)\.catch/);
  assert.match(html, /if \(PREVIEW\) \{ add\(esc\(L\('预览：/);
});

test('the messages to send, on a page of their own token; what each one does in brackets only when known', async () => {
  const { wantedMessages, WANTED_OPS_PAGE } = await import('../../relink-relay/live/wanted.js');
  const m = wantedMessages({ name: '戴雨森 Yusen Dai' }, [{ name: 'Stephen', state: 'wait' }, { name: '海森包', state: 'wait' }, { name: 'x', state: 'declined' }], { Stephen: ['数据商', 'data vendor'] }, 'S6Z34E84');
  assert.equal(m.n, 2);
  assert.match(m.zh, /^戴雨森你好！我们这次 AIE shanghai 社区的开发者共创了一个小应用。这两天上面已经有 2 个人给你留言，想认识你，包括 Stephen（数据商）、海森包。你如果有空可以看看：https:\/\/aie\.and\.bot\/s\/S6Z34E84\?m/);
  assert.match(m.en, /including Stephen \(data vendor\) and 海森包\. Have a look when you have a moment:/);
  assert.doesNotMatch(m.en, /curious/);
  assert.equal(m.preview, 'https://aie.and.bot/s/S6Z34E84?m&preview');
  assert.match(WANTED_OPS_PAGE, /fetch\('\/ops\/api\/wanted',\{headers:\{'x-ops-token':TOK\}\}\)/);
});

// (11-05, the user: a speaker who built a bot of their own before, going to that same app: "我们能刷成这个新用户，然后把
// 两个都衔接给他吗" → one question first, since someone else with a bot may have opened the link)
test('an app that already has their own bot: asked once, then the speaker bot folds into theirs', () => {
  const c = cut('async wantedClaim(', 'async wantedCards(');
  assert.match(c, /if \(cur && cur !== w\.sp\) \{/);
  assert.match(c, /put\("wanted:merge", \{ code, own: cur, at: Date\.now\(\) \}\)/);
  assert.match(c, /要把他们接到 @\$\{cur\} 上吗？回「是」就接上。/);
  const t = cut('async wantedMergeTurn(', 'async wantedMerge(');
  // read by Jev, never a word list; anything else goes on as a normal turn
  assert.match(t, /BIO_LLM\.decide\(\{ model: "typesafe\/jev-1\.13"/);
  assert.match(t, /if \(k === "other"\) return null;/);
  const m = cut('async wantedMerge(', 'async handOver(');
  assert.match(m, /pair\.connKnock\(s\.key, own, s\.text,/);
  assert.match(m, /put\(`wanted:merged:\$\{w\.sp\}`, own\)/);
  assert.match(m, /nodeMembersEdit\(env, w\.node, \[\], \[w\.sp\]\)/);
  assert.match(m, /merged: own/);
  // new requests to the folded bot reach theirs; its page is gone
  assert.match(cut('async connKnockSend(', 'async connAnswer('), /const folded = [\s\S]{0,120}wanted:merged:\$\{to\}[\s\S]{0,60}if \(folded\) to = folded;/);
  assert.match(src, /if \(!c \|\| !rec \|\| rec\.merged\) return null;/);
  // asked in the thread before anything else of the turn
  assert.match(src, /const wmr = vis \? null : await this\.wantedMergeTurn\(contact, text, onPart\)/);
});

// 11-06, the user, for Helen Yee's link: "把“我有在找他”放进去，然后这个数据可以写进我们双方"
test('POST /admin/knock sends a request from one bot\'s chat as if they asked there', () => {
  // or from a chat without a bot (11-06): b.contact
  assert.match(src, /async connKnockAdmin\(contact, handle, to, note, zh\) \{\n    const lines = \[\], me = await connWho\(this\.env, contact, handle\);/);
});
