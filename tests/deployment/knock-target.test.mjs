// Who a request to meet is for (relink-relay/live/network/knock-target.js). 11-28, the user on shaoxuan.neu.rip: a visitor
// asked to meet the page's owner, whose bot was built and not yet confirmed (unlisted:<handle>, in no directory), and
// heard "I couldn't find anyone called 少轩 Shaoxuan here, so nothing went to them".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { knockTarget } from '../../relink-relay/live/network/knock-target.js';

const dir = [{ handle: 'mira', name: 'Mira Test' }, { handle: 'kai', name: 'Kai Example（示例）' }];
const UNLISTED = { owner1: { entry: { handle: 'owner1', name: '齐示例 Qi Example' }, node: 'neurips-2026', role: 'attendee' } };
const unlisted = async (h) => UNLISTED[h] || null;
const opt = (o = {}) => ({ dir, unlisted, node: 'neurips-2026', ...o });

test('listed people as before: STATE ids, @handles, a renamed handle, a name only one person has', async () => {
  assert.deepEqual(await knockTarget('p1', opt({ ids: { p1: 'c:abc' } })), { pk: 'c:abc' });
  assert.deepEqual(await knockTarget('@mira', opt()), { pk: 'mira', name: 'Mira Test' });
  assert.deepEqual(await knockTarget('@old-mira', opt({ resolveHandle: (h) => h === 'old-mira' ? 'mira' : h })), { pk: 'mira', name: 'Mira Test' });
  assert.deepEqual(await knockTarget('Mira', opt()), { pk: 'mira', name: 'Mira Test' });
  assert.deepEqual(await knockTarget('Kai Example', opt()), { pk: 'kai', name: 'Kai Example（示例）' });
  assert.equal(await knockTarget('', opt()), null);
  assert.equal(await knockTarget('Nobody Here', opt()), null);
});

test('a bot built and not yet listed is found by its @handle, in its own event, with its name', async () => {
  assert.deepEqual(await knockTarget('@owner1', opt()), { pk: 'owner1', name: '齐示例 Qi Example' });
  assert.deepEqual(await knockTarget('owner1', opt()), { pk: 'owner1', name: '齐示例 Qi Example' });
  // a chat with no event named takes it too; another event's chat does not
  assert.deepEqual(await knockTarget('@owner1', opt({ node: '' })), { pk: 'owner1', name: '齐示例 Qi Example' });
  assert.equal(await knockTarget('@owner1', opt({ node: 'aie-shanghai-2026' })), null);
});

test('a name never finds an unlisted bot: it stays out of search until they confirm', async () => {
  const asked = [];
  const spy = async (h) => { asked.push(h); return UNLISTED[h] || null; };
  assert.equal(await knockTarget('齐示例 Qi Example', opt({ unlisted: spy })), null);
  assert.equal(await knockTarget('Qi Example', opt({ unlisted: spy })), null);
  // only strings shaped like a handle are looked up at all
  assert.deepEqual(asked, []);
  // the record unreadable: no one, as before
  assert.equal(await knockTarget('@owner1', opt({ unlisted: async () => null })), null);
});

test('the harness resolves knock targets through knockTarget, awaited, and names them from it', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const h = src.slice(src.indexOf('  async hConn('), src.indexOf('  cardNote('));
  assert.match(h, /await knockTarget\(raw, \{ ids: C\.S\.ids \|\| \{\}, dir, resolveHandle, node: C\.S\?\.node \|\| "", known,\s*unlisted: \(h\) => env\.RL\.get\(`unlisted:\$\{h\}`, "json"\)/);
  assert.doesNotMatch(h, /[^t] pkOf\(a\./, 'every pkOf call is awaited');
  assert.match(h, /let pk = await pkOf\(a\.to\);/);
});

test('the visitor page asks with the owner’s @handle', () => {
  const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
  const s = page.slice(page.indexOf('function choose(k, label){'), page.indexOf("if (k === 'feishu' || k === 'dingtalk' || k === 'wechat') return toApp"));
  const line = s.match(/VASKED = true; (var nm0[^\n]*)\n\s*return Promise\.resolve\(ask\((L\([^\n]*\))\)\)\.then/);
  assert.ok(line, 'visitor ask line');
  const say = (zh, owner) => new Function('ME', 'L', 'location', `${line[1]}\nreturn ${line[2]};`)({ owner }, (z, e) => zh ? z : e, { host: 'owner1.neu.rip' });
  assert.equal(say(false, { handle: 'owner1', name: '齐示例 Qi Example' }), 'I would like to meet 齐示例 Qi Example (@owner1, owner1.neu.rip)');
  assert.equal(say(true, { handle: 'owner1', name: '齐示例 Qi Example' }), '我想认识 齐示例 Qi Example（@owner1，owner1.neu.rip）');
  assert.equal(say(false, { name: 'Someone' }), 'I would like to meet Someone (owner1.neu.rip)');
});

// 11-30, the user's iMessage: qsx answered "给 @peng 回复，找我啥事" to the request @peng had sent; @peng was not listed (a
// fresh test bot), and the reply went to @pengyi-fs, another account named "Yi Peng"
test('someone this thread is already in touch with is found by their @handle first, listed or not', async () => {
  const d = [...dir, { handle: 'pengyi-fs', name: 'Yi Peng' }, { handle: 'yipeng', name: 'Yi Peng' }];
  assert.deepEqual(await knockTarget('@peng', opt({ dir: d, known: [{ pk: 'peng', name: '衣鹏 Yi Peng' }] })), { pk: 'peng', name: '衣鹏 Yi Peng' });
  assert.deepEqual(await knockTarget('peng', opt({ dir: d, known: [{ pk: 'peng' }] })), { pk: 'peng', name: 'peng' });
  // not in touch, not listed, not prepared: still nobody, never a lookalike
  assert.equal(await knockTarget('@peng', opt({ dir: d })), null);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /const known = \(await st\.get\("conn:pending"\) \|\| \[\]\)\.filter\(\(p\) => p\?\.other && !String\(p\.other\)\.startsWith\("c:"\)\)/);
});

// 11-30, the user: "handle或名字一定要高置信"
test('high confidence: an @handle is only that account, a name only a whole name, two of a name are asked about', async () => {
  const d = [{ handle: 'pengyi-fs', name: 'Yi Peng' }, { handle: 'yipeng', name: 'Yi Peng', affiliation: 'Solo builder' }, { handle: 'grace', name: 'Grace Li' }, { handle: 'graceliu', name: 'Grace Liu' }, { handle: 'qsx', name: '齐少轩 Qi Shaoxuan' }];
  // an @handle never becomes a name match, nor a lookalike
  assert.equal(await knockTarget('@yi-peng', opt({ dir: d })), null);
  assert.equal(await knockTarget('@peng', opt({ dir: d })), null);
  // a prefix is not a name; a first name two people have (one of them also a handle) is asked about
  assert.equal(await knockTarget('Gra', opt({ dir: d })), null);
  assert.deepEqual((await knockTarget('Grace', opt({ dir: d }))).ambiguous.map((x) => x.pk), ['grace', 'graceliu']);
  assert.deepEqual(await knockTarget('Grace Li', opt({ dir: d })), { pk: 'grace', name: 'Grace Li' });
  // a whole Chinese or Latin part of the name
  assert.deepEqual(await knockTarget('齐少轩', opt({ dir: d })), { pk: 'qsx', name: '齐少轩 Qi Shaoxuan' });
  assert.deepEqual(await knockTarget('Qi Shaoxuan', opt({ dir: d })), { pk: 'qsx', name: '齐少轩 Qi Shaoxuan' });
  // two people of that name: asked, never picked
  const amb = await knockTarget('Yi Peng', opt({ dir: d }));
  assert.deepEqual(amb.ambiguous.map((x) => x.pk), ['pengyi-fs', 'yipeng']);
  // someone already in touch with that name comes first
  assert.deepEqual(await knockTarget('Yi Peng', opt({ dir: d, known: [{ pk: 'peng', name: '衣鹏 Yi Peng' }] })), { pk: 'peng', name: '衣鹏 Yi Peng' });
  assert.deepEqual(await knockTarget('衣鹏', opt({ dir: d, known: [{ pk: 'peng', name: '衣鹏 Yi Peng' }] })), { pk: 'peng', name: '衣鹏 Yi Peng' });
});

test('the harness asks which one, says an @handle was not found, and never sends to someone other than the @handle written', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const h = src.slice(src.indexOf('  async hConn('), src.indexOf('  cardNote('));
  assert.match(h, /if \(!pk && ambig\?\.length\) return \{ show: L\(`叫「/);
  assert.match(h, /if \(!pk && \/\^@\/\.test\(String\(a\.to \|\| ""\)\.trim\(\)\)\) return \{ show: L\(`没找到/);
  assert.match(h, /if \(wrote\.length && !wrote\.includes\(pk\) && \["knock", "tell", "share_contact"\]\.includes\(tool\)\)/);
});
