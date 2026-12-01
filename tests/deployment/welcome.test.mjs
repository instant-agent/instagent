import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dingtalkWelcomeCard } from '../../relink-relay/live/instant/dingtalk.js';

// the event's welcome (relink-relay/live/index.js, 11-02): its text, the words that bring it back or get its two fixed
// answers, and how Feishu and WeChat show it. The relay is one bundle, so the welcome's own lines are read out of it.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const part = src.slice(src.indexOf('var WELCOME = {'), src.indexOf('var OB_POSTERS ='));
const join = src.match(/^var OB_JOIN = .*$/m)[0];
const wecom = src.slice(src.indexOf('function wecomWelcomeCard(W = WELCOME)'), src.indexOf('__name(wecomWelcomeCard'));
const W = new Function('hex', `${part}\n${join}\n${wecom}\nreturn { WELCOME, welcomeText, welcomeAsk, WELCOME_ANS, WELCOME_MENU, WELCOME_GUIDE, WELCOME_HELP, welcomeCard, welcomeWx, welcomeWa, OB_JOIN, wecomWelcomeCard, WELCOME_URL };`)(() => 'abc');

const ZH = `👋 欢迎来到 AI Engineer Shanghai！会议的事、身边的人，都可以问我。

议程：现在在讲什么、下一场在哪
WiFi 和现场指南：网络、签到、餐饮、地图
获取帮助：媒体达人、联系组织者、展商

认识更多人：和 1000+ AI builders 破冰，想认识人就跟我说。

有什么想问的，直接打字问我。`;
const EN = `👋 Welcome to AI Engineer Shanghai! Ask me anything about the event, or anyone around us.

Program: what's on now and next
WiFi & Venue: WiFi, check-in, food, map
Get Help: Media & Creators, Contact Organizer, Exhibitor

Networking: Icebreaking with 1000+ AI builders. Tell me if you'd like to meet people.

Just type a question.`;

test('each welcome button sends words that the relay already answers; the last opens the web page', () => {
  for (const zh of [true, false]) {
    const c = dingtalkWelcomeCard(zh, W.WELCOME[zh ? 'zh' : 'en'], W.welcomeAsk('program', zh), W.WELCOME_URL);
    const say = c.btns.filter((b) => b.actionURL.startsWith('dtmd://'));
    const said = say.map((b) => decodeURIComponent(b.actionURL.replace('dtmd://dingtalkclient/sendMessage?content=', '')));
    assert.equal(said.length, 4);
    assert.match(said[0], zh ? /现在在讲什么/ : /What's on now/);
    assert.ok(W.WELCOME_GUIDE.test(said[1]), said[1]);
    assert.ok(W.WELCOME_HELP.test(said[2]), said[2]);
    assert.ok(W.OB_JOIN.test(said[3]), said[3]);
    // 11-03: the web page is a button in every app's first welcome
    const last = c.btns[c.btns.length - 1];
    assert.equal(last.actionURL, W.WELCOME_URL);
    assert.match(last.title, zh ? /打开网页版/ : /Open the web page/);
    assert.ok(!c.text.includes('欢迎来到') && !c.text.includes('Welcome to'), 'the opening line is sent before the card, not in it');
  }
});

test('the text channels get the welcome exactly as written', () => {
  assert.equal(W.welcomeText(true), ZH);
  assert.equal(W.welcomeText(false), EN);
});

test('menu brings it back; WiFi and staff questions get their answers; the bracketed start word starts', () => {
  for (const t of ['菜单', 'menu', 'Menu', '【菜单】']) assert.ok(W.WELCOME_MENU.test(t), t);
  for (const t of ['WiFi 和现场指南', 'WiFi & venue', 'wifi', 'wifi密码', 'WiFi 密码是多少', 'what is the wifi password']) assert.ok(W.WELCOME_GUIDE.test(t), t);
  for (const t of ['获取帮助', 'Get Help', '联系组织者', 'Contact Organizer', '找工作人员']) assert.ok(W.WELCOME_HELP.test(t), t);
  for (const t of ['谁在做 wifi 芯片的创业？', 'menu planning agents']) assert.ok(!W.WELCOME_GUIDE.test(t) && !W.WELCOME_MENU.test(t), t);
  for (const t of ['开始', '【开始】', 'Start', '[start]']) assert.ok(W.OB_JOIN.test(t), t);
  assert.match(W.WELCOME_ANS.guide(true), /Hilton Honors/);
  assert.match(W.WELCOME_ANS.guide(false), /phone number/);
  assert.match(W.welcomeAsk('program', true), /现在在讲什么/);
  assert.equal(W.welcomeAsk('guide', false), 'WiFi & Venue');
  assert.ok(W.WELCOME_GUIDE.test(W.welcomeAsk('guide', true)) && W.WELCOME_HELP.test(W.welcomeAsk('help', true)));
});

test('Feishu shows a button per line and the start; WeChat lists the lines and the start in its menu', () => {
  const card = W.welcomeCard(true);
  assert.deepEqual(card.filter((e) => e.extra?.value.k === 'wel').map((e) => e.extra.value.a), ['program', 'guide', 'help']);
  const i = card.findIndex((e) => e.tag === 'action');
  assert.deepEqual(card[i].actions[0].value, { k: 'ob', zh: 1 });
  assert.match(card[i - 1].text.content, /认识更多人/);
  // WeChat (11-03): taps in blue with a mark, what each holds under it as plain text ("" id), the web page as a link
  const wx = W.welcomeWx(true);
  assert.deepEqual(wx.items.filter(([id]) => id && !id.startsWith('https://')).map(([id]) => id), ['w|program', 'w|guide', 'w|help', 'm|join']);
  assert.deepEqual(wx.items.filter(([id]) => !id).map(([, t]) => t.trim()), ['现在在讲什么、下一场在哪', '网络、签到、餐饮、地图', '媒体达人、联系组织者、展商', '和 1000+ AI builders 破冰']);
  assert.ok(wx.items.length <= 9, 'room for the 待处理 line under WeChat\'s ten');
  assert.match(wx.head, /^👋 欢迎来到 AI Engineer Shanghai！\n会议的事/);
  assert.doesNotMatch(wx.tail, /回「/);
});

test('the web page is in every app\'s first welcome (11-03)', () => {
  for (const zh of [true, false]) {
    const link = W.welcomeWx(zh).items.at(-1);
    assert.deepEqual(link, [W.WELCOME_URL, zh ? '🌐 打开网页版' : '🌐 Open the web page']);
    assert.ok(W.welcomeWa(zh).includes(W.WELCOME_URL));
    const act = W.welcomeCard(zh).find((e) => e.tag === 'action');
    assert.equal(act.actions.at(-1).url, W.WELCOME_URL);
  }
});

test('WeCom: the welcome on entering the chat is a button card within its limits, its keys the ones a tap maps back', () => {
  const c = W.wecomWelcomeCard();
  assert.equal(c.card_type, 'button_interaction');
  assert.ok(c.task_id && c.main_title.title.length <= 26 && c.sub_title_text.length <= 112);
  assert.deepEqual(c.button_list.map((b) => b.key), ['w|program', 'w|guide', 'w|help', 'm|join']);
  assert.ok(c.button_list.every((b) => b.text.length <= 10));
  for (const k of ['program', 'guide', 'help']) assert.ok(W.welcomeAsk(k, true));
});

test('the venue (11-05): the WiFi answer carries the floor map and where things are; "map" is the map and those lines alone', () => {
  for (const zh of [true, false]) {
    const g = W.WELCOME_ANS.guide(zh), m = W.WELCOME_ANS.map(zh), lang = zh ? 'zh' : 'en';
    assert.match(g, /Hilton Honors/);
    // the map is a paragraph of its own, the marker each app sends as a picture
    assert.ok(g.split(/\n{2,}/).includes(`[[img:/posters/${lang}/venue-map.jpg]] ${zh ? '会场地图' : 'Venue map'}`));
    assert.match(m, zh ? /签到台[\s\S]*主会场[\s\S]*洗手间/ : /Check-in[\s\S]*Main Stage[\s\S]*restrooms/);
    assert.doesNotMatch(m, /Hilton/);
    assert.match(m, new RegExp(`\\[\\[img:/posters/${lang}/venue-map\\.jpg\\]\\]`));
    assert.doesNotMatch(g, /会前在这里更新|posted here before the event/);
  }
  // the marker is one the apps already send as a picture
  const PROG_IMG = new Function(`${src.match(/^var PROG_IMG = .*$/m)[0]}\nreturn PROG_IMG;`)();
  assert.ok(PROG_IMG.test('[[img:/posters/zh/venue-map.jpg]] 会场地图'));
});
