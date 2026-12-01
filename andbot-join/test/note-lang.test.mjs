import test from 'node:test';
import assert from 'node:assert/strict';
import { both, errorOf, failure, langCode, langOfText, noteIn, putNote, resultNote } from '../note-lang.js';
import { notTheirs, readLink } from '../material-reader.js';

// 11-27, the user: "中英文版本根据用户系统语言和输入的语言，英文是主导". A reader note is kept in Chinese (note, as every older
// item has it) and in English (note_en); the language is picked where it is shown, English unless Chinese is asked for.
const HAN = /\p{Script=Han}/u;

test('a note in both languages: picked where it is shown, English first; an old Chinese-only note is shown as it is', () => {
  const item = putNote({}, '这个网站不让程序读取。', "This site doesn't let programs read it.");
  assert.equal(noteIn(item, 'en'), "This site doesn't let programs read it.");
  assert.equal(noteIn(item, 'zh'), '这个网站不让程序读取。');
  assert.equal(noteIn(item, undefined), "This site doesn't let programs read it.", 'no language: English');
  const old = { note: '读取超时，请重试' };
  assert.equal(noteIn(old, 'en'), '读取超时，请重试');
  assert.equal(noteIn(old, 'zh'), '读取超时，请重试');
  // a new note without English drops an English left from before
  putNote(item, '浏览器正在读取', '');
  assert.deepEqual(item, { note: '浏览器正在读取' });
  // the read result's skip, else error, else note, with its English
  assert.deepEqual(resultNote({ ...both('skip', '代码文件不读', 'Code files are not read'), note: 'x' }), ['代码文件不读', 'Code files are not read']);
  assert.deepEqual(resultNote({ error: 'HTTP 404' }), ['HTTP 404', '']);
  assert.deepEqual(resultNote({}), ['', '']);
  assert.deepEqual(errorOf(failure('打不开', 'Could not open it')), { error: '打不开', error_en: 'Could not open it' });
  assert.deepEqual(errorOf(new Error('HTTP 503')), { error: 'HTTP 503' });
});

test('the language of what someone typed, by script alone; a draft without a language is English', () => {
  assert.equal(langOfText('我想认识做 agent 评测的人'), 'zh');
  assert.equal(langOfText('who works on coding agents?'), 'en');
  assert.equal(langOfText('Met 王小明 at the poster session yesterday'), 'en');
  assert.equal(langOfText('https://github.com/x 这是我的'), 'zh');
  assert.equal(langOfText('👍', 'zh'), 'zh', 'nothing to go on: the fallback');
  assert.equal(langOfText(''), 'en');
  assert.equal(langCode('zh-CN'), 'zh'); assert.equal(langCode('zh'), 'zh');
  assert.equal(langCode('en-US'), 'en'); assert.equal(langCode('fr'), 'en'); assert.equal(langCode(undefined), 'en');
});

test('the reader says the same thing in English: a question where the Chinese asks, names and links kept', async () => {
  const page = notTheirs({ relation: 'unclear', what: 'a team page of Acme', unverified: true });
  assert.match(page.skip, /^这一页上没看到你的名字或账号，我还没理解它和你的关系（它是：a team page of Acme）。你可以讲讲/);
  assert.equal(page.skip_en, "I didn't see your name or account on this page, and I don't yet see how it relates to you (it is: a team page of Acme). Could you tell me how it relates to you? For example, did you make it, take part in it, or is it about you? Once you say, I'll read it again with that in mind.");
  const repost = notTheirs({ relation: 'repost', what: 'a quote of Karpathy' }, 'outlink');
  assert.match(repost.skip, /^这篇外链是转发或转载别人的内容/);
  assert.match(repost.skip_en, /^This linked page reposts or quotes someone else's content \(a quote of Karpathy\)/);
  assert.match(repost.skip_en, /tell me which part\.$/);
  // answered before anything is fetched
  for (const [url, zh, en] of [
    ['https://www.linkedin.com/in/someone', /^LinkedIn 要登录才看得到/, /^LinkedIn needs a login to see\. Three ways: /],
    ['https://xhslink.com/abc', /^这个小红书短链接没能打开。/, /^This Xiaohongshu short link didn't open\. In the Xiaohongshu app/],
    ['https://www.xiaohongshu.com/explore/123', /单篇笔记先不读/, /^On Xiaohongshu only your own profile is read, not single posts for now\./],
    ['not a link at all ::', /^这不像一个链接$/, /^This doesn't look like a link$/],
  ]) {
    const r = await readLink({}, url, {});
    assert.match(r.skip, zh, url); assert.match(r.skip_en, en, url);
    assert.doesNotMatch(r.skip_en, HAN, url);
  }
});
