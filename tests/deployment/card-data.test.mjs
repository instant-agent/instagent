import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webReplyParts } from '../../relink-relay/live/instant/first-web-poster.js';
import { CARD_DATA_SYS, cleanCard, cardKind, CARD_DATA_SHAPE, cardProblems, fitVerdict, DECK_SYS, unPronoun } from '../../relink-relay/live/instant/card-data.js';

// E3, 11-25: the people of a web reply as data for the page's own cards
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the card prompt: verdict first, names not pronouns, badges by kind, the language, no guessing a visitor', () => {
  const w = CARD_DATA_SYS('work', false, true), p = CARD_DATA_SYS('play', 'hant', false);
  assert.ok(w.indexOf('"verdict"') < w.indexOf('"points"') && /Write "verdict" first/.test(w));
  assert.match(w, /full name once, then their first name/); assert.match(w, /what happens when the two of you meet/); assert.match(w, /one "seek"/); assert.match(w, /one "interest" or "taste"/); assert.match(w, /the viewer is always "you"/); assert.match(w, /never opening with "Someone"/);
  assert.match(p, /k "taste" or "interest"/); assert.match(p, /Bring a controller/); assert.match(p, /Traditional Chinese/);
  assert.match(p, /never guess who you are/); assert.match(w, /leads straight with the concrete collision/); assert.match(w, /Never refer to the request or the question at all/); assert.match(p, /turned toward the evening/);
  assert.deepEqual(CARD_DATA_SHAPE.required, ['verdict', 'points', 'badges', 'written']);
});

test('the answer is held to the page\'s limits', () => {
  const ok = cleanCard({ written: true, verdict: ' Two halves of the same company. ', points: ['Junliang builds sim-to-real for what Yi deploys.', 'Junliang posts espresso tuning logs.', 'x', 'y'], badges: [{ k: 'work', label: 'Sim-to-real' }, { k: 'work', label: 'Robotics' }, { k: 'work', label: 'Third work one' }, { k: 'seek', label: 'Infra partners' }, { k: 'taste', label: 'Espresso' }, { k: 'stack', label: 'A label far over eighteen chars' }] }, 'work');
  assert.equal(ok.verdict, 'Two halves of the same company.');
  assert.equal(ok.points.length, 4, 'four on a card (11-27: three on their work, one on who they are)');
  assert.deepEqual(ok.badges.map((b) => b.label), ['Sim-to-real', 'Robotics', 'Infra partners', 'Espresso'], 'work: two doing, one seek, one life; ≤18');
  assert.equal(cleanCard({ written: false }, 'work'), null);
  assert.equal(cleanCard({ written: true, verdict: 'x', points: ['one'] }, 'work'), null, 'fewer than two points: no card');
  const long = cleanCard({ written: true, verdict: 'Someone who has already scaled what you are asking about.', points: ['a', 'b'], badges: [] }, 'work');
  assert.deepEqual([long.verdict, long.points.length], ['', 2], 'a verdict past two lines is left out, the card stays');
  assert.equal(cleanCard({ written: true, verdict: 'Someone fenced the robot in.', points: ['a', 'b'] }, 'work').verdict, '', 'no Someone opener');
  const play = cleanCard({ written: true, verdict: 'Bring a controller.', points: ['a', 'b'], badges: [{ k: 'taste', label: 'Ramen' }, { k: 'interest', label: 'Bouldering' }, { k: 'taste', label: 'Natural wine' }, { k: 'interest', label: 'Chess' }, { k: 'work', label: 'World models' }] }, 'play');
  assert.deepEqual(play.badges.map((b) => b.label), ['Ramen', 'Bouldering', 'Natural wine', 'World models']);
});

test('work or play is judged by a model, work when it is slow or unsure', async () => {
  assert.equal(await cardKind(async () => 'play', 'dinner in Sydney?'), 'play');
  assert.equal(await cardKind(async () => 'Work.', 'x'), 'work');
  assert.equal(await cardKind(async () => { throw new Error('down'); }, 'x'), 'work');
});

test('web only, behind CARDS_DATA on staging, sent before the pictures; the stream carries it', () => {
  assert.ok(src.includes('const dataP = this.env.CARDS_DATA === "on" && (contact.startsWith("web-") || !!this._webTurn) && !im && !IM_TURN.getStore() && !f.sheet && await this.ctx.storage.get("node") === "neurips-2026" ?'), 'only on the NeurIPS pages, which draw them');
  const a = src.indexOf('if (dataP) { const cd = await dataP; if (cd?.people?.length) await push("", FINDER, [], { cards: cd }); }');
  assert.ok(a > 0 && a < src.indexOf('const imgs = await renderCards(this.env, id, ok.length') && a < src.indexOf('if (f.sheet) {', a - 10));
  assert.ok(src.includes('onPart(this.out(body, to), { cards: opts.cards })'));
  assert.ok(src.includes('ms.filter((m) => m.handle && m.handle !== me)'), 'never themselves');
  assert.ok(src.includes('photo: pic ? `/api/avatar/${m.handle}.jpg` : null'));
  const ws = readFileSync(new URL('../../relink-relay/live/instant/web-chat-stream.js', import.meta.url), 'utf8');
  assert.ok(ws.includes('send({ type: "part", text, ...extra?.cards ? { cards: extra.cards } : {}'));
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), /^CARDS_DATA = "on"$/m);
  assert.ok(/^CARDS_DATA = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')));
});

test('nobody drops out: an unwritten card goes as a bare tile; no handle, not in the data', () => {
  assert.ok(src.includes('const c = cleanCard(j, kind) || { verdict: "", points: [], badges: [] };'));
  assert.ok(src.includes('return { kind, people };'));
});

// 11-25, interface's live check: the turn's onPart wrapper took one argument and the cards were lost on the way
test('the web reply records decorated text and delivers card metadata intact', async () => {
  const recorded = [], sent = [];
  const reply = webReplyParts((...args) => sent.push(args), text => text.toUpperCase(), text => recorded.push(text));
  const card = { cards: [{ title: 'Fictional card' }] };
  await reply('one', card);
  await reply('two');
  assert.deepEqual(recorded, ['ONE', 'TWO']);
  assert.deepEqual(sent, [['ONE', card], ['TWO']]);
});

// interface's dinner check, 11-25: pronouns, echoed requests, formulaic verdicts, play judged as work, no photos
test('output checks find what one repair pass should fix', () => {
  const B3 = [{ k: 'work', label: 'a' }, { k: 'work', label: 'b' }, { k: 'seek', label: 'c' }];
  assert.deepEqual(cardProblems({ verdict: 'Dinner, then a badminton rematch.', points: ['Inkyu Lee builds robots that assemble dinner.', 'Inkyu plays badminton.'], badges: B3 }, {}, 'Inkyu Lee'), []);
  assert.equal(cardProblems({ verdict: 'Your hands could use her tactile reward.', points: ['a', 'b'], badges: B3 }, {}).length, 1, 'a pronoun in the verdict counts');
  assert.equal(cardProblems({ verdict: 'x', points: ['Klemens Iten builds X.', 'Klemens Iten grew up in Zug.'], badges: B3 }, {}, 'Klemens Iten').length, 1, 'the full name twice');
  assert.equal(cardProblems({ verdict: 'x', points: ['a', 'b'], badges: [] }, {}).length, 1, 'too few badges');
  assert.equal(cardProblems({ verdict: 'x', points: ['a', 'b'], badges: [] }, {}, '', 'play').length, 0, 'play: fewer is fine');
  assert.match(CARD_DATA_SYS('play', false, true), /never a research topic/);
  assert.equal(unPronoun('which he designs, so he asks his lab and her team; ask her', 'James'), "which James designs, so James asks James's lab and James's team; ask James");
  assert.equal(fitVerdict('Your hands could use her reward.'), '');
  const bad = cardProblems({ verdict: '', points: ['You asked for someone fun, and he builds robots.', 'His lab bakes.'] }, { verdict: 'Someone fun' });
  assert.equal(bad.length, 4, 'pronoun in the points, the verdict opening with Someone, the request echoed, no badges');
  assert.ok(cardProblems({ verdict: '', points: ['a', 'b'], badges: B3 }, { verdict: '你的上下文，他来做版本回滚。' }).some((x) => /no word for the person at all/.test(x)), 'a short verdict with 他 is told why, not to use a name');
  assert.equal(cardProblems({ verdict: 'x', points: ['她做触觉。', 'b'], badges: B3 }, {}).length, 1);
  assert.equal(fitVerdict('Dinner plans with a robot brain attached, and more words'), '');
  assert.match(DECK_SYS(false), /shares a frame or wording with another/);
});
test('the relay repairs once, edits the deck verdicts together, and judges kind with a shape', () => {
  assert.ok(src.includes('const bad = j ? cardIssues(j, m.name, kind, zh) : [];'));
  assert.ok(src.includes('{ tag: "card-deck", schema: DECK_SHAPE, ms: 10e3 }'));
  assert.ok(src.includes('{ tag: "card-kind", schema: KIND_SHAPE, ms: 6e3 }'));
});

// 11-25: after a deploy, a chat object reset mid-turn; the retry waits a moment; unexpected 500s are logged with why
test('the web retry waits after a code reset, and an unexpected failure is logged', () => {
  const ws = readFileSync(new URL('../../relink-relay/live/instant/web-chat-stream.js', import.meta.url), 'utf8');
  assert.ok(ws.includes('if (/reset because its code was updated/i.test(String(error?.message || error))) await new Promise((r) => setTimeout(r, 1500));'));
  assert.match(src, /projectLog\.error\("request failed"/);
});

// interface, 11-25: the request echoed in another form
test('an opening that refers back to the request in any form goes to the repair', () => {
  const B3 = [{ k: 'work', label: 'a' }, { k: 'work', label: 'b' }, { k: 'seek', label: 'c' }];
  for (const p0 of ['Your question about world models for robot manipulation lands on Zhikang Chen\'s HAI paper.', 'Your world-model question lands on Pranav Wagh\'s work.', 'You asked for tactile hands, and Yankai builds them.', '你问的触觉方向正好是 Yankai 的主业。'])
    assert.equal(cardProblems({ verdict: 'x', points: [p0, 'b'], badges: B3 }, {}).length, 1, p0);
  assert.equal(cardProblems({ verdict: 'x', points: ['Your grasp benchmarks are what Yankai Fu has been missing.', 'b'], badges: B3 }, {}).length, 0, 'about you, not the request');
  assert.match(CARD_DATA_SYS('work', false, true), /Never refer to the request or the question at all/);
});

// 11-25, the user: "这个词感觉是deepseek flash碰撞出大家相关上下文后，sonnet只是最后生成卡片词吧"
test('two-stage cards: the fast model finds facts with sources, one Sonnet call writes the deck', async () => {
  const M = await import('../../relink-relay/live/instant/card-data.js');
  assert.equal(M.FLASH_MODEL, 'deepseek/deepseek-v4.1-flash');
  assert.match(M.COLLIDE_SYS(true), /Facts only, each from the material given, with where it came from/);
  assert.match(M.COLLIDE_SYS(true), /never a research topic/);
  const w = M.WRITE_SYS('play', false, true);
  assert.match(w, /all of them together/); assert.match(w, /no two verdicts in the set share a frame/); assert.match(w, /Never refer to the request/); assert.match(w, /full name once, then the first name/); assert.match(w, /The first point is their hook/);
  const b = M.factsBlock({ handle: 'yk', name: 'Yankai Fu', aff: 'PKU' }, { links: [{ fact: 'DeCAL tactile reward', source: 'Character file' }], hook: { fact: 'plays badminton', source: 'Their own bot' }, doing: ['Tactile RL'], seek: 'Sim partners', life: ['Badminton'] });
  assert.ok(b.includes('## yk · Yankai Fu, PKU') && b.includes('- link: them: DeCAL tactile reward | you: (nothing in your card) (Character file)') && b.includes('- hook: plays badminton') && b.includes('- life: Badminton'));
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('if (await this.flag("CARDS_FLASH", contact)) return this.cardsFlash(contact, query, ms, zh);'));
  assert.ok(src.includes('{ tag: "card-write", schema: CARD_DATA_SHAPE, ms: 12e3 }'), 'one small Sonnet call per person, in parallel');
  assert.ok(src.includes('pipeline: "flash-each"') && src.includes('{ tag: "card-deck", schema: DECK_SHAPE, ms: 10e3 }'));
  assert.ok(src.includes('onMatch: quietFind && !dataOnly && !imE3 ?') && src.includes('if (dataP && await this.flag("CARDS_FLASH", contact)) {'), 'no hidden picture cards on the NeurIPS page');
  assert.match(M.WRITE_ONE_SYS('work', false, true), /You write one person's card/);
  assert.ok(!/no two verdicts/.test(M.WRITE_ONE_SYS('work', false, true)));
  assert.equal(M.cardProblems({ verdict: 'x', points: ['You and Yixuan Yixuan both think in graphs.', 'b'], badges: [{ k: 'work', label: 'a' }, { k: 'work', label: 'b' }, { k: 'seek', label: 'c' }] }, {}).length, 1, 'a doubled name');
  assert.match(M.WRITE_SYS('play', false, true), /when life is empty, only that one/);
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), /^CARDS_FLASH = "(on|sims|off)"$/m);
  // production takes staging's value (11-30, the user: "把生产环境应该承接的功能都承接")
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8'), /^CARDS_FLASH = "off"$/m);
});

// main, 11-26: a claim about "you" must come from the viewer's own card
test('the viewer side is kept apart, given to the writer, and every claim about you is checked against it', async () => {
  const M = await import('../../relink-relay/live/instant/card-data.js');
  assert.match(M.COLLIDE_SYS(true), /Never move a fact of this person onto the viewer/);
  assert.match(M.WRITE_ONE_SYS('work', false, true), /About you \(the viewer\), say only what THE VIEWER below says/);
  const b = M.factsBlock({ handle: 'h', name: 'Hyunji Lee' }, { links: [{ you: '', them: 'PhD at NTU', source: 'CV' }], doing: [], life: [] });
  assert.ok(b.includes('you: (nothing in your card)') && b.includes('(first name: Hyunji)'));
  assert.equal(M.speaksOfYou(['Hyunji builds X.', 'Hyunji climbs.']), false);
  assert.equal(M.speaksOfYou(['You and Hyunji are both at NTU.']), true);
  assert.match(M.YOU_CHECK_SYS, /does not state or directly imply/);
  assert.match(M.DECK_SYS(false), /"Your X, their Y" more than once is a shared template/);
  assert.match(M.COLLIDE_SYS(true), /never a research topic, a school, a degree, a city or where they grew up/);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('THE VIEWER (you; the only source for anything said about you)'));
  assert.equal((src.match(/await this\.youUnsupported\(viewer, /g) || []).length, 4, 'the flash path, again after the fix, on a varied opening and on a rewritten verdict; the live card says nothing about the viewer (11-27)');
});

// testing, 11-26 flash3: 20 of 24 openings "Your work on … meets X's …", play hooks not first, places as badges, hedges
test('openings vary across a deck, play leads with the hook, no hedges, no places as badges', async () => {
  const M = await import('../../relink-relay/live/instant/card-data.js');
  const play = M.WRITE_ONE_SYS('play', false, true), work = M.WRITE_ONE_SYS('work', false, true);
  assert.match(play, /The first point is their hook/); assert.match(work, /opening with them, not with you/);
  assert.match(work, /no hedges \("which may matter to you"\)/); assert.match(work, /drop any that is a place, a school, a degree/);
  assert.match(M.DECK_SYS(false), /Openings, like verdicts, must not share a template/); assert.match(M.DECK_SYS(false), /never add a claim about the viewer/);
});

test('verdicts go through the "you" check, and the log counts which check a first draft failed', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('await this.youUnsupported(viewer, [...c.points, c.verdict].filter(Boolean))'));
  assert.ok(src.includes('!(await this.youUnsupported(viewer, [t])).length'), 'a rewritten verdict too');
  assert.ok(src.includes('fixed_for: why'));
});

// 11-27 walk: 5 of 9 cards had no verdict (over the page's length, dropped without a second try) and showed only
// name and affiliation; a deck verdict with 它 went through
test('a missing or too-long verdict goes back once; a verdict calling the person 它 is not kept', async () => {
  const { cardProblems, cleanCard, fitVerdict } = await import('../../relink-relay/live/instant/card-data.js');
  const j = { verdict: '你的办公 agent 正好缺一个能把长期记忆整理成状态的方法', points: ['MemOS: 把长期记忆做成操作系统层', 'Runs weekly reading group', 'Climbs on weekends'], badges: [{ k: 'work', label: 'Memory' }, { k: 'work', label: 'Agents' }, { k: 'interest', label: 'Climbing' }] };
  const c = cleanCard(j, 'work');
  assert.equal(c.verdict, '');
  assert.ok(cardProblems(c, j, 'Ada Lin', 'work').some((x) => /has 30 characters and the card holds 20: write a shorter one, at most 16/.test(x)));
  assert.ok(!cardProblems({ ...c, verdict: '记忆层的操作系统' }, j, 'Ada Lin', 'work').some((x) => /verdict/.test(x)));
  assert.equal(fitVerdict('你的记忆层，等它睡一觉再整理。'), '');
});

// 11-28: one picture per badge for the no-photo card (component's octopus figure); only names the page draws survive
test('badge glyphs: the model may name one from the list, anything else is dropped', async () => {
  const { GLYPHS, CARD_OTHER_SYS, WRITE_ONE_SYS } = await import('../../relink-relay/live/instant/card-data.js');
  for (const sys of [CARD_DATA_SYS('work', false, true), CARD_OTHER_SYS('play', true, false), WRITE_ONE_SYS('work', false, true)]) { assert.match(sys, /"g": one picture name from this list, only when the label plainly is that thing/); assert.ok(sys.includes(GLYPHS.join(' '))); }
  for (const g of ['link', 'pin', 'plus', 'knot', 'clock', 'layers', 'download']) assert.ok(!GLYPHS.includes(g));
  const c = cleanCard({ verdict: 'x', points: ['a', 'b'], badges: [{ k: 'work', label: 'Rust', g: 'code' }, { k: 'seek', label: 'Cofounder', g: 'link' }, { k: 'interest', label: 'Tennis', g: 'Racket' }] }, 'work');
  assert.deepEqual(c.badges, [{ k: 'work', label: 'Rust', g: 'code' }, { k: 'seek', label: 'Cofounder' }, { k: 'interest', label: 'Tennis', g: 'racket' }]);
});
