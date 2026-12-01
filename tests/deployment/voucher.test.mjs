import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOUCHER, makeCodes, normCode, voucherBadge, voucherStaffPage } from '../../relink-relay/live/voucher.js';
import { connCardPage } from '../../relink-relay/live/conncard.js';

// 11-05, the user and the hotel: 100 codes made ahead, one per person on their first connection card from now on, in its
// top-right corner; the staff look a code up and redeem it once, and see how many and when; at the 45th, call the user
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('100 codes of three letters or digits, none alike, no 0/O/1/I/L to misread', () => {
  const cs = makeCodes();
  assert.equal(cs.length, VOUCHER.N);
  assert.equal(new Set(cs).size, cs.length);
  assert.ok(cs.every((c) => /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{3}$/.test(c)));
  assert.equal(normCode(' 7k-3 '), '7K3');
});

test('the code sits in the card corner, both grounds; no code, no corner', () => {
  const d = (code, light) => ({ kind: 'conn', cards: [{}], conn: { zh: true, light, title: '记住，再找回', sub: '', code,
    me: { name: '陈默', handle: 'chenmo', acc: '#5f7fa3', motif: 'stars', key: 'chenmo' }, other: { name: '林小禾', handle: 'linxiaohe', acc: '#b0704f', motif: 'rings', key: 'linxiaohe' } } });
  assert.match(connCardPage(d('7K3', false)), /class="vcode zh"><div class="in"><div class="dr"><svg[\s\S]*<svg[\s\S]*<svg[\s\S]*<\/div><b><span>7<\/span><span>K<\/span><span>3<\/span><\/b><small>希尔顿大堂吧 · 饮品码<\/small><div class="wh">请于今日/);
  assert.match(connCardPage(d('7K3', true)), /class="vcode /);
  assert.doesNotMatch(connCardPage(d(undefined, false)), /class="vcode /);
  assert.match(connCardPage(d('7K3', false)), /请于今日14:00-19:00前往兑换/);
  assert.equal(voucherBadge('<x>', false, true).includes('<x>'), false);
});

test('the staff page: look up, redeem, the count, the 45th', () => {
  const h = voucherStaffPage('/d/v/k');
  assert.match(h, /api\("\/c\/"\+cur,\{method:"POST"\}\)/);
  // the button always there, grey unless the code is there to redeem (the user: "核销按钮直接常显…置灰显示")
  assert.match(h, /<button class="go" id="go" disabled>核销<\/button>/);
  assert.match(h, /g\.disabled=!cur/);
  assert.match(h, /已核销/);
  assert.match(h, /s\.used>=s\.alert/);
  assert.match(h, /核销时间/);
  // how: one code one drink of these, and what the card looks like (the user: "核销网址下方也展示一下卡片的样态")
  assert.match(voucherStaffPage('/code', true, '<p>x</p>'), /一个人验一个码，可以在下面这些饮品里任选一杯[\s\S]*<span>拿铁<\/span><span>美式<\/span><span>软饮<\/span><span>啤酒<\/span>[\s\S]*srcdoc="<p>x/);
});

test('the relay: one object hands out and redeems; a card that did not go gives its code back; staff by their key only', () => {
  const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const give = cut('async vGive(', 'async vBack(');
  assert.match(give, /await st\.get\(`v:of:\$\{pk\}`\)\) return null/);
  const red = cut('async vRedeem(', 'async vStats(');
  assert.match(red, /if \(c\.state === "used"\) return \{ code, state: "used"/);
  // a test code is redeemed like any, never counted
  assert.match(red, /if \(!c\.test\) await st\.put\("v:used"/);
  assert.match(cut('async vTest(', 'async vGet('), /test: true/);
  const job = cut('async function connCardSend(', '__name(connCardSend');
  // every card carries the person's one code (11-06): given on the first, the same one again on each after it; only a
  // code given with a card that did not go goes back
  assert.match(job, /fresh = o\.dry \|\| !on \? null : await V\.vGive\(me\.pk, me\.name\)/);
  assert.match(job, /const code = o\.dry \? "7K3" : !on \? null : fresh \|\| \(await V\.vOf\(me\.pk\)\.catch\(\(\) => null\)\)\?\.code \|\| null;/);
  assert.match(job, /if \(fresh && \/\^error\|\^failed\|\^no-\/\.test\(String\(sent\)\)\) await V\.vBack\(me\.pk, fresh\)/);
  assert.match(cut('async vStats(', 'async eroomGet('), /out\.all = all/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"voucher\.js"/);
});

test('the short address aie.and.bot/code: the site sends it to the relay, which asks the staff 口令 and counts wrong ones', () => {
  const site = readFileSync(new URL('../../relink-onepager/aie-site/worker.js', import.meta.url), 'utf8');
  assert.match(site, /u\.pathname === "\/code" \|\| u\.pathname\.startsWith\("\/code\/"\)[\s\S]{0,200}t\.pathname = "\/vcode" \+ u\.pathname\.slice\(5\)/);
  const h = voucherStaffPage('/code', true);
  assert.match(h, /PIN=true/);
  assert.match(h, /headers:PIN\?\{"x-pin":kp\(\)\}:\{\}/);
  assert.match(h, /请输入核销口令/);
});
