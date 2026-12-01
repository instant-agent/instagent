// Recent works (11-01): every reader's works as links with dates (about 6 months) and the full text of the last 60
// days, in one shared format; dates only from what the page or the platform's own ids give.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { workDate, workDay, snowflakeDate, objectIdDate, shortcodeDate, altDate, idDate, recentWorks, withWorks, worksDates, dropWorks, WORKS_MS, FULL_MS, WORKS_MAX, FULL_EACH, FULL_TOTAL } from '../quality.js';
import { youtubeFeed, jikePosts, weixinWorks, weixinSection, WEIXIN_OLDER } from '../sources.js';
import { EXTRACT, WORKS } from '../extract.js';

const NOW = Date.UTC(2026, 10, 1, 12);
const ago = (d) => new Date(NOW - d * 86400e3).toISOString();

test('work dates: the formats the platforms use, and none made up', () => {
  assert.equal(workDate('2026-10-05', NOW), Date.UTC(2026, 9, 5));
  assert.equal(workDate('2026年10月5日', NOW), Date.UTC(2026, 9, 5));
  assert.equal(workDate('Sat Oct 05 12:00:00 +0800 2026', NOW), Date.UTC(2026, 9, 5, 4));
  assert.equal(workDate(1790000000, NOW), 1790000000000);
  assert.equal(workDate('1790000000000', NOW), 1790000000000);
  assert.equal(workDate('3天前', NOW), NOW - 3 * 86400e3);
  assert.equal(workDate('5 hours ago', NOW), NOW - 5 * 3600e3);
  assert.equal(workDate('昨天 12:30', NOW), NOW - 86400e3);
  assert.equal(workDate('10-05', NOW), Date.UTC(2026, 9, 5));
  // a month-day later than today is last year's
  assert.equal(workDate('12-25', NOW), Date.UTC(2025, 11, 25));
  for (const none of ['', null, undefined, 0, 'soon', '置顶']) assert.equal(workDate(none, NOW), 0);
});

test('work days keep the zone the date carries, or the site zone for plain instants', () => {
  assert.equal(workDay('Sat Oct 05 07:00:00 +0800 2026', NOW), '2026-10-05');
  assert.equal(workDay('2026-10-04T23:30:00Z', NOW, 480), '2026-10-05');
  assert.equal(workDay('2026-10-04T23:30:00Z', NOW, 0), '2026-10-04');
  assert.equal(workDay('2026-10-04', NOW, 480), '2026-10-04');
  assert.equal(workDay('', NOW), '');
});

test('dates from the platforms\' own ids: TikTok and 抖音 video ids, 小红书 note ids, Instagram alt text', () => {
  assert.equal(new Date(snowflakeDate('7301234567890123456', NOW)).toISOString(), '2023-11-14T08:39:03.000Z');
  assert.equal(snowflakeDate('123', NOW), 0);
  assert.equal(snowflakeDate('9' + '0'.repeat(18), NOW), 0); // beyond now: not a date
  assert.equal(new Date(objectIdDate('64a1b2c3000000001203abcd', NOW)).toISOString(), '2023-07-02T17:24:19.000Z');
  assert.equal(objectIdDate('not-an-id', NOW), 0);
  assert.equal(altDate('Photo by Ann Lee on October 05, 2026. May be an image of a cat.'), Date.UTC(2026, 9, 5));
  assert.equal(altDate('Ann 于 2026年10月5日 发布的照片'), Date.UTC(2026, 9, 5));
  assert.equal(altDate('a cat on a sofa'), 0);
  assert.ok(idDate('tiktok', 'https://www.tiktok.com/@ann/video/7301234567890123456', NOW) > 0);
  assert.ok(idDate('xiaohongshu', 'https://www.xiaohongshu.com/explore/64a1b2c3000000001203abcd?xsec_token=x', NOW) > 0);
  assert.equal(idDate('bilibili', 'https://www.bilibili.com/video/BV1xx411c7mD', NOW), 0);
});

test('recent works: about 6 months of links, newest first, the last 60 days in full', () => {
  const r = recentWorks([
    { date: ago(100), title: 'Spring talk', url: 'https://a.example/spring', text: 'The spring talk body. '.repeat(20) },
    { date: ago(5), title: 'Fresh post', url: 'https://a.example/fresh', text: 'Fresh body. '.repeat(30) },
    { date: ago(300), title: 'Last year', url: 'https://a.example/old' },
    { date: ago(20), url: 'https://a.example/short', text: 'A short caption' },
    { date: ago(30), url: 'https://a.example/rt', text: 'RT @someone their words' },
    { date: ago(5), title: 'Fresh post', url: 'https://a.example/fresh' },
  ], { now: NOW });
  const lines = r.text.split('\n');
  assert.equal(lines[0], '## 最近的作品（近 6 个月）');
  assert.equal(lines[1], `- ${ago(5).slice(0, 10)} · Fresh post · https://a.example/fresh`);
  assert.equal(lines[2], `- ${ago(20).slice(0, 10)} · A short caption · https://a.example/short`);
  assert.equal(lines[3], `- ${ago(100).slice(0, 10)} · Spring talk · https://a.example/spring`);
  assert.match(r.text, /（6 个月以前的 1 条没列）\n（另有 1 条是转发别人的，没算进来）/);
  assert.doesNotMatch(r.text, /Last year|their words/);
  // full text: the fresh one only; the short caption is already its title; the spring talk is older than 60 days
  assert.match(r.text, new RegExp(`## 近两个月的全文\\n\\n### Fresh post \\(${ago(5).slice(0, 10)}\\) https://a\\.example/fresh\\n\\nFresh body\\.`));
  assert.doesNotMatch(r.text, /### A short caption|The spring talk body/);
  assert.equal(r.listed, 3);
  assert.equal(r.full, 1);
});

test('recent works: capped at 40 links, 3000 characters each and 20000 in all', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ date: ago(i), title: `Post ${i}`, url: `https://a.example/${i}`, text: 'x'.repeat(5000) }));
  const r = recentWorks(many, { now: NOW });
  assert.equal(r.listed, WORKS_MAX);
  assert.equal((r.text.match(/^- /gm) || []).length, 40);
  const bodies = r.text.split('## 近两个月的全文')[1].split(/^### .*$/m).slice(1).map((b) => b.trim());
  assert.ok(bodies.every((b) => b.length <= FULL_EACH + 1));
  assert.ok(bodies.reduce((n, b) => n + b.length, 0) <= FULL_TOTAL + bodies.length);
  assert.ok(bodies.length >= 6 && bodies.length <= 7);
  assert.equal(WORKS_MS, 183 * 86400e3);
  assert.equal(FULL_MS, 60 * 86400e3);
});

test('recent works without dates keep the page order and say so once; none is read in full', () => {
  const r = recentWorks([{ url: 'https://v.example/2', text: 'second caption' }, { url: 'https://v.example/1', text: 'first caption '.repeat(20) }], { now: NOW });
  assert.equal(r.text, '## 最近的作品（近 6 个月）\n（没拿到日期）\n- second caption · https://v.example/2\n- first caption first caption first caption first caption first caption first capt… · https://v.example/1');
  const mixed = recentWorks([{ url: 'https://v.example/x', text: 'undated' }, { date: ago(3), url: 'https://v.example/y', text: 'dated' }], { now: NOW });
  assert.match(mixed.text, /- \d{4}-\d{2}-\d{2} · dated · https:\/\/v\.example\/y\n- undated · https:\/\/v\.example\/x\n（最后 1 条没拿到日期）/);
  assert.equal(recentWorks([], { now: NOW }).text, '');
});

test('nothing in 6 months: the newest few older works, marked as older, and not in full', () => {
  const r = recentWorks(Array.from({ length: 8 }, (_, i) => ({ date: ago(400 + i), title: `Old ${i}`, url: `https://o.example/${i}`, text: 'body '.repeat(100) })), { now: NOW });
  assert.match(r.text, /^## 较早的作品（近 6 个月没有新作品）\n- \d{4}-\d{2}-\d{2} · Old 0 · /);
  assert.equal((r.text.match(/^- /gm) || []).length, 5);
  assert.match(r.text, /（更早的 3 条没列）$/);
  assert.equal(r.older, true);
  assert.doesNotMatch(r.text, /近两个月的全文/);
});

test('withWorks folds a reader\'s works into its text, dating TikTok ids and Instagram alt text', () => {
  const now = Date.now();
  const id = String((BigInt(Math.floor((now - 3 * 86400e3) / 1000)) << 32n) + 12345n);
  const t = withWorks({ text: '名字：Ann', title: 'Ann', works: [{ url: `https://www.tiktok.com/@ann/video/${id}`, text: 'my dance' }] }, { site: 'tiktok', now });
  assert.equal(t.works, undefined);
  assert.match(t.text, new RegExp(`^名字：Ann\\n\\n## 最近的作品（近 6 个月）\\n- ${new Date(now - 3 * 86400e3).toISOString().slice(0, 10)} · my dance · https://www.tiktok.com/@ann/video/${id}$`));
  const ig = withWorks({ text: 'ann', works: [{ url: 'https://www.instagram.com/p/AbCdE1/', text: `Photo by Ann on ${new Date(now - 86400e3).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })} ${new Date(now - 86400e3).getUTCDate()}, ${new Date(now - 86400e3).getUTCFullYear()}. May be a cat.` }] }, { site: 'instagram', now });
  assert.match(ig.text, /- \d{4}-\d{2}-\d{2} · Photo by Ann on/);
  assert.doesNotMatch(ig.text, /没拿到日期/);
  assert.deepEqual(withWorks({ text: 'plain' }), { text: 'plain' });
  assert.deepEqual(withWorks({ text: 'plain', works: [] }), { text: 'plain' });
});

test('works dates are read back for the stale note; a newer works list replaces the older one', () => {
  const text = 'bio\n\n## 最近的作品（近 6 个月）\n- 2026-10-05 · a · https://x\n- 2026-09-01 · b\n\n## 近两个月的全文\n\n### a (2026-10-05) https://x\n\nbody';
  assert.deepEqual(worksDates(text), [Date.UTC(2026, 9, 5), Date.UTC(2026, 8, 1)]);
  assert.equal(dropWorks(text), 'bio');
  assert.equal(dropWorks('bio only'), 'bio only');
});

test('YouTube feed entries become works with their links and descriptions', () => {
  const xml = `<feed><entry><yt:videoId>abc123def45</yt:videoId><title>T1</title><link rel="alternate" href="https://www.youtube.com/watch?v=abc123def45"/><published>${ago(2)}</published><media:group><media:title>Talk &amp; demo</media:title><media:description>What the talk covers, in some detail.</media:description></media:group></entry>
<entry><yt:videoId>zzz999yyy88</yt:videoId><title>T2</title><published>${ago(400)}</published></entry></feed>`;
  const w = youtubeFeed(xml);
  assert.deepEqual(w[0], { date: ago(2), title: 'Talk & demo', url: 'https://www.youtube.com/watch?v=abc123def45', text: 'What the talk covers, in some detail.' });
  assert.equal(w[1].url, 'https://www.youtube.com/watch?v=zzz999yyy88');
  const r = recentWorks(w, { now: NOW });
  assert.match(r.text, /- \d{4}-\d{2}-\d{2} · Talk & demo · https:\/\/www\.youtube\.com\/watch\?v=abc123def45\n（6 个月以前的 1 条没列）/);
  assert.match(r.text, /### Talk & demo \(\d{4}-\d{2}-\d{2}\) https:\/\/www\.youtube\.com\/watch\?v=abc123def45\n\nWhat the talk covers/);
});

test('即刻 posts: own posts with links and dates, reposts left out, picture posts kept', () => {
  const w = jikePosts([
    { id: '6970a7dd9f3cd84f652d8513', type: 'ORIGINAL_POST', createdAt: '2026-10-29T23:16:38.009Z', content: '今天发布了新版本' },
    { id: '6ae407b4136b2761c62754d9', type: 'REPOST', createdAt: '2026-10-30T02:57:56.810Z', content: '转一下' },
    { id: '6ae3d3d6136b2761c621568e', type: 'ORIGINAL_POST', createdAt: '2026-10-20T01:00:00.000Z', content: '', pictures: [{}] },
    { id: '6ae3d3d6136b2761c621568f', type: 'ORIGINAL_POST', createdAt: '2026-10-19T01:00:00.000Z', content: '' },
  ]);
  assert.equal(w.length, 3);
  const r = recentWorks(w, { now: NOW, tz: 480 });
  assert.match(r.text, /^## 最近的作品（近 6 个月）\n- 2026-10-30 · 今天发布了新版本 · https:\/\/m\.okjike\.com\/originalPosts\/6970a7dd9f3cd84f652d8513\n- 2026-10-20 · （只有图片） · https:\/\/m\.okjike\.com\/originalPosts\/6ae3d3d6136b2761c621568e\n（另有 1 条是转发别人的，没算进来）$/);
});

test('公众号 works keep titles and dates; only a resolved mp.weixin address is kept as the link', () => {
  const w = weixinWorks([
    { title: '新文章', at: ago(3).slice(0, 10), url: 'https://mp.weixin.qq.com/s?__biz=abc', body: '正文'.repeat(200), summary: '摘要' },
    { title: '旧一点', at: ago(90).slice(0, 10), summary: '讲了一件事', link: '/link?url=expires' },
  ]);
  assert.deepEqual(w[1], { date: ago(90).slice(0, 10), title: '旧一点——讲了一件事', url: '', text: '' });
  const r = recentWorks(w, { now: NOW, tz: 480 });
  assert.match(r.text, /- \d{4}-\d{2}-\d{2} · 新文章 · https:\/\/mp\.weixin\.qq\.com\/s\?__biz=abc\n- \d{4}-\d{2}-\d{2} · 旧一点——讲了一件事\n/);
  assert.match(r.text, /### 新文章 \(\d{4}-\d{2}-\d{2}\) https:\/\/mp\.weixin\.qq\.com\/s\?__biz=abc\n\n正文/);
  assert.doesNotMatch(r.text, /expires/);
});

test('即刻: a post that only shares a link is not their work; their words on a link say what it shares', () => {
  const w = jikePosts([
    { id: 'a1', type: 'ORIGINAL_POST', createdAt: '2026-10-29T23:16:38.009Z', content: '', linkInfo: { title: '#800. 唐·瓦伦丁与红杉资本画像', linkUrl: 'https://www.xiaoyuzhoufm.com/episode/x' } },
    { id: 'a2', type: 'ORIGINAL_POST', createdAt: '2026-10-28T01:00:00.000Z', content: '这期讲得很好', linkInfo: { title: '一期播客' } },
  ]);
  const r = recentWorks(w, { now: NOW, tz: 480 });
  assert.match(r.text, /^## 最近的作品（近 6 个月）\n- 2026-10-28 · 这期讲得很好 （分享：一期播客） · https:\/\/m\.okjike\.com\/originalPosts\/a2\n（另有 1 条是转发别人的，没算进来）$/);
});

test('公众号: own articles Sogou shows only from years ago do not say the account stopped posting', () => {
  const r = weixinSection([{ title: '旧文', at: '2017-12-30', summary: '年度盘点' }], { now: NOW });
  assert.ok(r.older);
  assert.ok(r.text.startsWith(WEIXIN_OLDER + '\n- 2017-12-30 · 旧文——年度盘点'));
  assert.doesNotMatch(r.text, /近 6 个月没有新作品/);
});

test('the browser extractors are self-contained: each compiles on its own, as the page receives it', () => {
  for (const [name, fn] of Object.entries({ ...EXTRACT, ...WORKS })) {
    const src = `(${fn})`;
    assert.doesNotThrow(() => new vm.Script(src), name);
    // no names from this module: the source mentions nothing it does not define (spot check of the shared helpers)
    assert.doesNotMatch(src, /\b(recentWorks|withWorks|workDate|quality)\b/, name);
  }
  assert.deepEqual(Object.keys(EXTRACT).sort(), ['douyin', 'instagram', 'linkedin', 'tiktok', 'weibo', 'x', 'xiaohongshu']);
});

test("works from the page's own feed come first, only this person's, no duplicates", async () => {
  const { mergeWorks } = await import("../reader-cf.js");
  const url = "https://www.douyin.com/user/MS4wME?from_tab_name=main";
  const feed = [
    { url: "https://www.douyin.com/video/7702790418803590006", date: 1761900000, text: "own", author: "MS4wME" },
    { url: "https://www.douyin.com/video/7600000000000000001", date: 1761800000, text: "someone else's", author: "OTHER" },
  ];
  const page = [{ url: "https://www.douyin.com/video/7702790418803590006", date: "", text: "dom copy" }, { url: "https://www.douyin.com/video/7500000000000000002", date: "", text: "dom only" }];
  const out = mergeWorks("douyin", url, feed, page);
  assert.deepEqual(out.map((w) => w.text), ["own", "dom only"]);
  assert.equal(out[0].author, undefined);
});

test('Instagram shortcodes carry their post time (media id >> 23, Instagram epoch); short or odd codes give none', () => {
  const now = Date.UTC(2026, 10, 1);
  assert.equal(new Date(shortcodeDate('DfIY71Lku89', now)).toISOString(), '2026-10-30T19:59:43.728Z');
  assert.equal(new Date(idDate('instagram', 'https://www.instagram.com/reel/DeTUk4sDSp-/', now)).toISOString().slice(0, 10), '2026-10-10');
  assert.equal(shortcodeDate('AbCdE1', now), 0);
  assert.equal(idDate('instagram', 'https://www.instagram.com/p/AbCdE1/', now), 0);
  const r = withWorks({ text: 'nasa', works: [{ url: 'https://www.instagram.com/p/DfIY71Lku89/', text: 'Our Sun knows how to get in the spirit! ' + 'x'.repeat(300) }] }, { site: 'instagram', now });
  assert.match(r.text, /- 2026-10-30 · Our Sun knows how to get in the spirit!/);
  assert.match(r.text, /## 近两个月的全文/);
});

test('B站 works come from the site\'s own upload list (title, description, publish time), up to six months', async () => {
  const now = Date.now(), day = 86400;
  const page = (pn) => Array.from({ length: 30 }, (_, i) => ({ bvid: 'BV1' + String(pn * 100 + i).padStart(9, 'a'), title: `视频 ${pn}-${i}`, desc: i === 0 ? '-' : `介绍 ${pn}-${i}`, pubdate: Math.floor(now / 1000) - (pn - 1) * 120 * day - i * 4 * day }));
  const asked = [];
  const ctx = { location: { pathname: '/946974', href: 'https://space.bilibili.com/946974' }, document: { querySelectorAll: () => [] }, URL, setTimeout: (f) => f(),
    fetch: async (u) => { asked.push(u); const pn = Number(new URL(u).searchParams.get('pn')); return { json: async () => ({ code: 0, data: { archives: page(pn) } }) }; } };
  const works = await vm.runInNewContext(`(${WORKS.bilibili})()`, ctx);
  assert.equal(asked.length, 2);
  assert.match(asked[0], /mid=946974/);
  assert.equal(works.length, 60);
  assert.equal(works[0].text, '');
  assert.equal(works[1].title, '视频 1-1');
  assert.equal(works[1].text, '介绍 1-1');
  const r = withWorks({ text: '名字：影视飓风', works }, { site: 'bilibili', now: now + 1000 });
  assert.match(r.text, /## 最近的作品（近 6 个月）\n- \d{4}-\d{2}-\d{2} · 视频 1-0 · https:\/\/www\.bilibili\.com\/video\/BV1/);
  assert.match(r.text, /## 近两个月的全文/);
  assert.doesNotMatch(r.text, /没拿到日期/);
});
