import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TG_TALKS, TG_STREAMS, transcriptsInfo, tgSection, tgFile } from '../../relink-relay/live/transcripts.js';

// 11-06, the user: "如果有用户想要的话，就说有 Transgull 的 transcript 可以分享给他，是关于这个演讲的详细内容，但是不太准确，也没有经过嘉宾审定。
// 然后把 Transgull 的链接丢给他就好"; "按这个最新议程和实际上排的这个线，把这些排下来"
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const agenda = JSON.parse(readFileSync(new URL('../../relink-onepager/aie-site/site/program/agenda.json', import.meta.url), 'utf8'));

test('the harness has the transcript tool, says when to call it, and runs it', () => {
  assert.match(src, /\|about_service\|transcript\|programme\)\$\/;/);
  assert.match(src, /\n- transcript \{talk\?: a talk's id from its list, later\?: true when they want it sent once it exists\} \(Transgull's transcripts/);
  assert.match(src, /Someone who wants what was said in a talk[^\n]*transcript first[^\n]*not reviewed by the speaker[^\n]*transcript \{talk\} and answer from its text[^\n]*never offered unasked/);
  assert.match(src, /case "transcript": \{\n(?:[^\n]*\n){1,4}\s+const t = a\.talk \? TG_TALKS\.find/);
  assert.match(src, /await fetch\(`\$\{TG_BASE\}\$\{t\.id\}\.md`\)/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml']) assert.ok(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8').includes('"transcripts.js"'), f);
});

test('every talk is on the agenda (or the breakout talk that was not) and points at a stream with its share link', () => {
  const ids = new Set(agenda.sessions.map((s) => s.id));
  for (const t of TG_TALKS) {
    assert.ok(ids.has(t.id) || t.id === 'aj-waytoagi', t.id);
    assert.match(TG_STREAMS[t.s].link, /^https:\/\/transgull\.com\/event-interpretation-share\/evt_\w+\?pwd=[\w-]+&topic=\d+$/);
  }
  // the breakout ran in another order than the agenda: Alyssa Lee last
  const b = TG_TALKS.filter((t) => TG_STREAMS[t.s].title.includes('Breakout')).sort((x, y) => x.at.localeCompare(y.at));
  assert.equal(b.at(-1).id, 'alyssa-lee');
});

test('what the model gets: the note and every title in Chinese and English, each talk with its own file and times', () => {
  const zh = transcriptsInfo(), en = zh;
  assert.match(zh, /没有经过嘉宾审定，仅供个人参考，请勿对外传播/);
  assert.match(en, /not fully accurate, not reviewed by the speaker, for their own reference only and not to be shared further/);
  assert.match(en, /call transcript \{talk: its id\} and answer from the text/);
  assert.match(en, /构建Agent：昨天、今天与明天 \/ Building Agents: Yesterday, Today, Tomorrow · Clemens Rawert · ran 11-05 10:06–10:22/);
  assert.ok(en.length < 14000);
});

// 11-06, the user: "最好把它和具体讲者的内容切块分开，这样能按照议程来。也可以让他下载分别的 MD 吧"; "如果非要在对话里问也行，就塞上下文"
test('each transcribed talk has its own file on the site, served as UTF-8 text, and one talk is read from its own section', () => {
  const dir = new URL('../../relink-onepager/aie-site/site/transcripts/', import.meta.url);
  const done = TG_TALKS.filter((t) => t.md);
  assert.ok(done.length >= 39);
  for (const t of done) { const md = readFileSync(new URL(`${t.id}.md`, dir), 'utf8'); assert.match(md, /\n## 中文\n/); assert.match(md, /\n## English\n/); assert.match(md, /没有经过嘉宾审定。仅供个人参考，请勿对外传播/); assert.match(md, /来源 Source：Transgull[^\n]*https:\/\/transgull\.com\/event-interpretation-share\//); assert.equal(tgFile(t), `https://aie.and.bot/transcripts/${t.id}.md`); }
  assert.match(readFileSync(new URL('../../relink-onepager/aie-site/site/_headers', import.meta.url), 'utf8'), /\/transcripts\/\*\n  Content-Type: text\/plain; charset=utf-8/);
  const md = readFileSync(new URL('clemens-rawert.md', dir), 'utf8');
  const en = tgSection(md, false), zh = tgSection(md, true);
  assert.ok(en.length > 1000 && !en.includes('## 中文') && !en.includes('## 原文'));
  assert.ok(zh.length > 500 && !zh.includes('## English'));
  const one = transcriptsInfo({ talk: 'clemens-rawert', text: en });
  assert.match(one, /^TRANSCRIPT of 构建Agent/); assert.ok(one.includes(en)); assert.match(one, /https:\/\/aie\.and\.bot\/transcripts\/clemens-rawert\.md/);
  assert.match(transcriptsInfo({ talk: 'nope' }), /No talk "nope"/);
});

// 11-06, the user: "实时翻译这个按钮也可以加在还没有这个功能的人上面：他可以选中 transcribe，然后回头会发给他"
test('a talk not transcribed yet: kept on its list when they want it, sent by /admin/tgsend once its file is up', () => {
  assert.match(src, /const k = `tgwant:\$\{t\.id\}`, list = await env\.RL\.get\(k, "json"\)/);
  // 11-06, the user: "这个服务真的有做吗？…别变成假的骗人家了": sent by the cron once the file is up, not only by hand
  assert.match(src, /async function tgCron\(env\) \{\n  const keys = \(await env\.RL\.list\(\{ prefix: "tgwant:" \}\)\)\.keys;/);
  assert.match(src, /await env\.RL\.delete\(k\);\n  const sent = \[\], failed = \[\];/);
  const page = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');
  assert.match(page, /data-tx="/); assert.match(page, /data-txw="/);
  assert.match(page, /return ask\(L\('「' \+ t2\(tw && tw\.title\) \+ '」的转录出来后发给我'/);
  assert.match(page, /仅供个人参考，请勿对外传播/);
});
