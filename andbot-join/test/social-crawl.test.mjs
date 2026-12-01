import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { deflateSync } from 'node:zlib';
import { readGitHub, readLink, readSite } from '../material-reader.js';
import { pagePictures } from '../read-page.js';
import { pickPictures, htmlPictureCandidates, defaultAvatar, githubIdenticon, largerPicture } from '../social-pictures.js';
import { readGitHubSource, readBlueskySource, readHuggingFaceSource } from '../sources-api.js';
import { crawlRoute, crawlCron, saveCrawlResult, verifiedLink, withCrawl } from '../crawl.js';

const now = Date.parse('2026-11-29T12:00:00Z'), fresh = '2026-11-11T12:00:00Z', old = '2026-06-01T12:00:00Z';
const run_id = 'test-run';
const fixture = (routes, calls = []) => async (raw, opts) => {
  const url = new URL(raw);
  calls.push([url, opts]);
  const value = routes[url.pathname + url.search] ?? routes[url.pathname];
  if (value === undefined) throw new Error(`No fixture for ${url.pathname + url.search}`);
  if (value instanceof Response) return value;
  return typeof value === 'string' ? new Response(value, { headers: { 'content-type': 'text/html' } }) : Response.json(value);
};

function png(grid, scale = 12) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0); out.write(type, 4); out.set(data, 8);
    let crc = -1;
    for (const byte of out.subarray(4, out.length - 4)) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    out.writeUInt32BE((~crc) >>> 0, out.length - 4);
    return out;
  };
  const size = grid.length * scale, ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8;
  const raster = Buffer.alloc(size * (size + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) raster[y * (size + 1) + 1 + x] = Number(grid[Math.floor(y / scale)][Math.floor(x / scale)]) * 85;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raster)), chunk('IEND', Buffer.alloc(0))]);
}

const grid = ['00100', '11011', '01110', '10101', '00000'];
test('picture selection ranks the person’s name and largest source ahead of square and OG, excluding graphics', async () => {
  const html = `<img src="/square.png" width="200" height="200">
    <img src="/alice-logo.png" alt="Alice Lee" width="200" height="200">
    <img src="/alice-wide.png" alt="Alice Lee" width="400" height="200">
    <picture><source srcset="/alice-400.webp 400w, /alice-900.webp 900w"><img src="/alice-small.png" alt="Alice Lee" width="200" height="200"></picture>
    <img data-src="/headshot.png" src="data:image/png;base64,AAAA" width="150" height="150">
    <div style="background-image: url('/photo.jpg')" aria-label="Portrait"></div>
    <img src="/person.svg" alt="Alice Lee" width="200" height="200"><meta content="/og.jpg" property="og:image">`;
  const { pictures } = pickPictures(htmlPictureCandidates(html), { site: 'homepage', name: 'Alice Lee', base: 'https://test.example' });
  assert.deepEqual(pictures.map((p) => [new URL(p.src).pathname, p.how]), [
    ['/alice-900.webp', 'name'], ['/headshot.png', 'keyword'], ['/photo.jpg', 'keyword'], ['/square.png', 'top_square'], ['/og.jpg', 'og_image'],
  ]);
  assert.equal(pictures[0].avatar, true);
  assert.equal(pickPictures([{ src: '/alice_lee.jpg', w: 200, h: 200 }], { site: 'homepage', name: 'Alice Lee', base: 'https://test.example' }).pictures[0].how, 'name');
});

test('default avatars and supported higher resolution URLs', async () => {
  assert.equal(defaultAvatar('bluesky'), true);
  assert.equal(defaultAvatar('linkedin', 'https://static.licdn.com/default.png'), true);
  assert.equal(defaultAvatar('linkedin', 'https://static.licdn.com.example.test/photo.png'), false);
  assert.equal(pickPictures([{ src: 'https://pbs.twimg.com/default_profile_images/id_normal.png', selected: true, w: 200, h: 200 }], { site: 'x' }).hasDefault, true);
  assert.equal(await githubIdenticon(png(grid)), true);
  assert.equal(await githubIdenticon(png(['00101', ...grid.slice(1)])), false);
  assert.equal(await githubIdenticon(png(['00200', ...grid.slice(1)])), false);
  assert.equal(largerPicture('x', 'https://pbs.twimg.com/profile_images/id_normal.png'), 'https://pbs.twimg.com/profile_images/id_400x400.png');
  assert.equal(new URL(largerPicture('github', 'https://avatars.githubusercontent.com/u/1?s=20')).searchParams.get('s'), '460');
  assert.match(largerPicture('scholar', 'https://scholar.google.com/citations?view_op=view_photo&user=abc'), /400/);
});

test('page pictures keep the original bytes and use a screenshot when the original cannot be fetched', async (t) => {
  const bytes = png(grid), large = 'https://images.example/large.png';
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url) => url === large ? new Response(bytes) : new Response(null, { status: 404 }));
  const shots = [];
  const jpg = Buffer.from([255, 216, 255, 192, 0, 8, 8, 0, 200, 0, 200, 3, 255, 217]);
  const page = {
    evaluate: async (_fn, selector) => typeof selector === 'string' ? [
      { i: 0, src: 'https://images.example/small.png', srcsets: [large + ' 2x'], w: 240, h: 240, alt: 'Alice Lee' },
      { i: 1, src: 'https://images.example/unavailable.jpg', w: 240, h: 240, alt: 'Portrait' },
    ] : null,
    $: async (selector) => ({ screenshot: async () => { shots.push(selector); return jpg.toString('base64'); } }),
  };
  const pictures = await pagePictures(page, 'homepage', 4, { name: 'Alice Lee', original: true });
  assert.deepEqual(pictures.map(({ how, mime }) => [how, mime]), [['name', 'image/png'], ['keyword', 'image/jpeg']]);
  assert.deepEqual(Buffer.from(pictures[0].bytes), bytes);
  assert.deepEqual(Buffer.from(pictures[1].bytes), jpg);
  assert.deepEqual(shots, ['[data-andbot-pic="1"]']);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('GitHub delivers recent events, at most ten repositories and truncated repo README, while keeping the profile README', async () => {
  const user = { login: 'Alice', name: 'Alice Lee', bio: 'Verbatim bio', company: 'Test Lab', location: 'Metro', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' };
  const repos = Array.from({ length: 11 }, (_, i) => ({ name: `r${i}`, full_name: `Alice/r${i}`, description: 'Repo description', topics: ['testing'] }));
  const readme = '📗'.repeat(1600) + '\nLast line.';
  const calls = [];
  const fetcher = fixture({
    '/users/Alice': user, '/users/Alice/repos': repos, '/repos/Alice/Alice': { private: false }, '/repos/Alice/Alice/readme': readme,
    ...Object.fromEntries(repos.slice(0, 10).map((r) => [`/repos/${r.full_name}/readme`, readme])),
    '/users/Alice/events/public': [
      { id: '21', type: 'PushEvent', created_at: fresh, repo: { name: 'Alice/r1' }, payload: { commits: [{ message: 'Omit commit detail' }] } },
      { id: '22', type: 'PullRequestEvent', created_at: fresh, repo: { name: 'else/r2' }, payload: { action: 'opened', pull_request: { title: 'Original PR title', html_url: 'https://github.com/else/r2/pull/1' } } },
      { id: '23', type: 'IssuesEvent', created_at: old, repo: { name: 'Alice/r1' }, payload: { action: 'opened', issue: { title: 'Old issue' } } },
      { id: '24', type: 'IssuesEvent', created_at: fresh, repo: { name: 'Alice/r1' }, payload: { action: 'opened', issue: { title: 'Original issue title' } } },
      { id: '25', type: 'CreateEvent', created_at: fresh, repo: { name: 'Alice/r3' }, payload: { ref_type: 'repository' } },
      { id: '26', type: 'ReleaseEvent', created_at: fresh, repo: { name: 'Alice/r3' }, payload: { release: { name: 'v1' } } },
      ...[
        ['WatchEvent', { action: 'started' }], ['ForkEvent'], ['MemberEvent'], ['IssueCommentEvent'], ['PullRequestReviewEvent'],
        ['IssuesEvent', { action: 'closed' }], ['PullRequestEvent', { action: 'synchronize' }], ['CreateEvent', { ref_type: 'branch' }],
      ].map(([type, payload], i) => ({ id: String(30 + i), type, payload, created_at: fresh, repo: { name: 'Alice/r1' } })),
    ],
  }, calls);
  const r = await readGitHubSource({ GITHUB_TOKEN: 'fixture-token' }, 'Alice', { now, fetcher });
  assert.ok(r.records[0].text.endsWith(readme));
  assert.equal(r.records.filter((x) => x.kind === 'repo').length, 10);
  assert.equal([...r.records[1].text.split('\n\n').at(-1)].length, 1500);
  assert.deepEqual(r.records.filter((x) => x.kind === 'activity').map((x) => [x.text, x.posted_at]), [['Push · Alice/r1', fresh], ['Pull request · else/r2\n\nOriginal PR title', fresh], ['Issue · Alice/r1\n\nOriginal issue title', fresh], ['Create · Alice/r3', fresh], ['Release · Alice/r3\n\nv1', fresh]]);
  assert.ok(calls.every(([url, o]) => url.hostname === 'api.github.com' && o.headers.authorization === 'Bearer fixture-token'));
  assert.equal(r.avatar.how, 'api');
});

test('join GitHub keeps core material on social failures with one event request and five unique READMEs', async (t) => {
  const login = 'alice', created_at = new Date().toISOString();
  const repos = ['alice', 'tool', 'other', 'demo', 'fifth', 'sixth'].map((name) => ({
    name, full_name: login + '/' + name, description: name + ' repo description', pushed_at: created_at,
  }));
  const events = Array.from({ length: 35 }, (_, i) => ({
    id: String(i + 1), type: 'PushEvent', created_at, repo: { name: 'alice/tool' },
  }));
  const calls = [];
  let limited = false;
  t.mock.method(globalThis, 'fetch', async (raw) => {
    const u = new URL(raw);
    calls.push(u);
    if (u.hostname === 'raw.githubusercontent.com') return new Response('Unique README ' + u.pathname.split('/')[2]);
    if (u.hostname === 'github.com') return new Response('<li class="pinned-item-list-item js-pinned-item-list-item"><a href="/Alice/Tool"><span class="repo">tool</span></a><p class="pinned-item-desc">tool repo description</p></li>');
    if (u.pathname === '/users/alice') return Response.json({ login, bio: 'Original profile', avatar_url: 'https://images.example/photo.png' });
    if (u.pathname === '/users/alice/repos') return Response.json(repos);
    if (u.pathname === '/users/alice/events/public' && !limited) return Response.json(events);
    return new Response(null, { status: 429 });
  });
  const r = await readGitHub({}, [login]);
  assert.equal([...r.text.matchAll(/^## activity/gm)].length, 30);
  assert.equal([...r.text.matchAll(/^- (?:Alice\/Tool|tool): tool repo description/gm)].length, 1);
  const readmes = calls.filter((u) => u.hostname === 'raw.githubusercontent.com').map((u) => u.pathname.toLowerCase());
  assert.equal(readmes.length, 5);
  assert.equal(new Set(readmes).size, 5);
  assert.equal([...r.text.matchAll(/Unique README alice/g)].length, 1);
  assert.equal(calls.filter((u) => u.hostname === 'api.github.com').length, 3);
  limited = true;
  const fallback = await readGitHub({}, [login]);
  assert.match(fallback.text, /Original profile/);
  assert.match(fallback.text, /tool repo description/);
  assert.doesNotMatch(fallback.text, /^## activity/m);
});

test('join maps Bluesky and Hugging Face failures to hints in both languages', async (t) => {
  t.mock.method(globalThis, 'fetch', async (raw) => new Response(null, { status: raw.includes('bsky') ? 429 : 404 }));
  // the reason is kept in Chinese (skip) and English (skip_en) whatever the draft's language; it is picked where shown (note-lang.js)
  for (const lang of ['zh', 'en']) {
    const bsky = await readLink({}, 'https://bsky.app/profile/alice.test', { lang });
    assert.match(bsky.skip, /Bluesky.*\u9650\u5236\u8BFB\u53D6/);
    assert.match(bsky.skip_en, /Bluesky.*rate-limited/);
    const hf = await readLink({}, 'https://huggingface.co/alice', { lang });
    assert.match(hf.skip, /Hugging Face.*\u627E\u4E0D\u5230/);
    assert.match(hf.skip_en, /Hugging Face.*Account not found/);
  }
});

test('Hugging Face reads up to five results per category and only looks up missing descriptions', async () => {
  const calls = [], projects = Array.from({ length: 7 }, (_, i) => ({ id: 'alice/r' + i, description: i === 0 ? 'Listed description' : undefined }));
  const r = await readHuggingFaceSource('alice', { fetcher: async (raw) => {
    const u = new URL(raw);
    calls.push(u);
    if (u.pathname === '/api/users/alice/overview') return Response.json({ user: { name: 'Alice' } });
    if (/^\/api\/(models|datasets|spaces)$/.test(u.pathname)) {
      assert.equal(u.searchParams.get('limit'), '5');
      return Response.json(projects);
    }
    assert.match(u.pathname, /^\/api\/(models|datasets|spaces)\/alice\/r[1-4]$/);
    return Response.json({ description: 'Detail description' });
  } });
  assert.equal(r.records.filter((x) => x.kind === 'repo').length, 15);
  assert.equal(calls.length, 1 + 3 + 12);
});

test('Bluesky follows cursors, drops old posts, other authors, reposts and replies', async () => {
  const did = 'did:plc:fixture', feed = '/xrpc/app.bsky.feed.getAuthorFeed', profile = '/xrpc/app.bsky.actor.getProfile';
  const post = (id, body, extras = {}, author = did, createdAt = fresh, record = {}) => ({ post: { uri: `at://${did}/app.bsky.feed.post/${id}`, author: { did: author }, record: { text: body, createdAt, ...record } }, ...extras });
  const query = new URLSearchParams({ actor: did, filter: 'posts_no_replies', limit: 100, cursor: 'next' });
  const r = await readBlueskySource('alice.test', { now, fetcher: fixture({
    [profile]: { did, handle: 'alice.test', description: 'Public bio' },
    [feed]: { cursor: 'next', feed: [post('1', 'First\n\nparagraph'), post('2', 'Repost', { reason: {} }), post('3', 'Reply', {}, did, fresh, { reply: {} }), post('4', 'Someone else', {}, 'did:plc:else')] },
    [`${feed}?${query}`]: { feed: [post('5', 'Second post'), post('6', 'Too old', {}, did, old)] },
  }) });
  assert.equal(r.avatarReason, 'default_avatar');
  assert.deepEqual(r.records.filter((x) => x.kind === 'post').map((x) => x.text), ['First\n\nparagraph', 'Second post']);
});

test('Hugging Face returns profile, project links, source descriptions and avatar', async () => {
  const r = await readHuggingFaceSource('alice', { fetcher: fixture({
    '/api/users/alice/overview': { user: { fullname: 'Alice Lee', bio: 'Original bio', avatarUrl: '/avatars/alice.png' } },
    '/api/models': [{ id: 'alice/model', cardData: { description: 'Model details' } }],
    '/api/datasets': [{ id: 'alice/dataset', description: 'Dataset details' }],
    '/api/spaces': [{ id: 'alice/space', cardData: { short_description: 'Space details' } }],
  }) });
  assert.deepEqual(r.records.map((x) => [x.url, x.text]), [
    ['https://huggingface.co/alice', 'Alice Lee\n\nOriginal bio'],
    ['https://huggingface.co/alice/model', 'alice/model\n\nModel details'],
    ['https://huggingface.co/datasets/alice/dataset', 'alice/dataset\n\nDataset details'],
    ['https://huggingface.co/spaces/alice/space', 'alice/space\n\nSpace details'],
  ]);
  assert.equal(r.avatar.src, 'https://huggingface.co/avatars/alice.png');
});

test('homepage uses the verified personal path, strips chrome, follows four links and converts PDF with Workers AI', async () => {
  const url = new URL('https://lab.example/~alice/'), calls = [], original = '<main><p>Original &amp; exact body.</p></main>';
  const home = `<body><header>Site banner</header><nav>${['about', 'cv.pdf', 'news', 'research', 'blog'].map((x) => `<a href='${x}'>${x}</a>`).join('')}</nav>${original}<footer>Footer</footer></body>`;
  const env = { AI: { toMarkdown: async ({ blob }) => { assert.equal(blob.type, 'application/pdf'); assert.equal(await blob.text(), '%PDF-fixture'); return { format: 'markdown', data: 'My résumé\n\nResearch text.' }; } } };
  const r = await readSite(env, url, { crawl: true, name: 'Alice Lee', fetcher: fixture({
    '/~alice/': home, '/~alice/about': original, '/~alice/cv.pdf': new Response('%PDF-fixture', { headers: { 'content-type': 'application/pdf' } }),
    '/~alice/news': original, '/~alice/research': original,
  }, calls) });
  assert.equal(r.records.length, 5);
  assert.equal(calls.length, 5);
  assert.equal(r.records[0].text, 'Original & exact body.');
  assert.ok(r.records.some((x) => x.text === 'My résumé\n\nResearch text.'));
});

test('crawl stays inside the verified path across links and redirects and skips paper PDFs', async () => {
  const home = new URL('https://lab.example/~alice/'), calls = [];
  const html = '<main>Personal research</main>' + [
    ['/~bob/about', 'About'], ['/~carol/cv.pdf', 'CV'], ['/~alicex/cv.pdf', 'CV'],
    ['paper.pdf', 'Research paper'], ['research', 'Research'], ['redirect', 'Link'], ['download', 'Paper'],
    ['bio.pdf#page=1', '<strong>\u7B80\u5386</strong>'],
  ].map(([href, text]) => '<a href="' + href + '">' + text + '</a>').join('');
  const pdf = () => new Response('%PDF-fixture', { headers: { 'content-type': 'application/pdf' } });
  const env = { AI: { toMarkdown: async () => ({ data: 'R\u00E9sum\u00E9' }) } };
  const r = await readSite(env, home, { crawl: true, fetcher: fixture({
    '/~alice/': html, '/~alice/bio.pdf': pdf(), '/~alice/research': '<main>Research</main>', '/~alice/download': pdf(),
    '/~alice/redirect': new Response(null, { status: 302, headers: { location: '/~bob/about' } }),
  }, calls) });
  assert.deepEqual(calls.map(([url]) => url.pathname), ['/~alice/', '/~alice/bio.pdf', '/~alice/research', '/~alice/redirect', '/~alice/download']);
  assert.deepEqual(r.records.map(({ url }) => new URL(url).pathname), ['/~alice/', '/~alice/bio.pdf', '/~alice/research']);
  await assert.rejects(readSite(env, new URL('paper.pdf', home), { crawl: true, fetcher: fixture({}, calls) }), { reason: 'not_html' });
  assert.equal(calls.length, 5);
});

test('join renders for images at most once and only if no image downloaded, with the legacy avatar rule', async (t) => {
  const home = new URL('https://lab.example/');
  const text = '<main>Alice studies robust systems and describes her published work. '.repeat(4) + '</main>';
  const img = (file, alt = '') => '<img src="/' + file + '" alt="' + alt + '" width="200" height="200">';
  const bytes = Buffer.concat([png(grid, 30), Buffer.alloc(2200)]);
  const calls = [], rendered = [];
  let usable = true;
  t.mock.method(globalThis, 'fetch', async (raw) => {
    const url = new URL(raw);
    calls.push(url.pathname);
    if (url.pathname === '/') return new Response(text + '<link type="application/rss+xml" href="/feed.xml"><a href="/about">About</a>' +
      img('named.png', 'Alice') + img('profile-qr.png', 'Portrait') + img('scan.png', '\u5934\u50CF \u4E8C\u7EF4\u7801'));
    if (url.pathname === '/about') return new Response(text + '<meta property="og:image" content="/og-portrait.png">' + img('missing.png'), {
      headers: { 'content-type': 'text/html' },
    });
    if (url.pathname === '/named.png' && usable) return new Response(bytes);
    if (url.pathname === '/og-portrait.png' && usable) return new Response(bytes);
    return new Response(null, { status: 404 });
  });
  const env = { BROWSER: {}, BIO_LLM: { chat: async () => ({ ok: true, text: JSON.stringify({ who: 'Alice studies robust systems.',
    pages: [1, 2].map((n) => ({ n, relation: 'self', role: 'Researcher', what: 'Her work', evidence: 'Alice studies robust systems' })),
  }) }) } };
  const ctx = { name: 'Alice', marks: ['Alice'], pics: { take: async () => 4, back: async () => {} } };
  const render = async (_env, url) => { rendered.push(url); return { pictures: [] }; };
  const first = await readSite(env, home, ctx, render);
  assert.equal(rendered.length, 0);
  assert.deepEqual(first.pics.map((p) => [p.how, p.avatar]), [['name', false], ['og_image', false]]);
  assert.ok(!calls.includes('/profile-qr.png') && !calls.includes('/scan.png'));
  usable = false;
  const second = await readSite(env, home, ctx, render);
  assert.equal(second.pics, undefined);
  assert.deepEqual(rendered, [home.href]);
});

test('crawl drops QR images and saves an OG-only or top-square image as a photo', async () => {
  const home = new URL('https://lab.example/~alice/');
  const qr = '<img src="/alice-wechat.png" alt="Portrait" width="150" height="150">' +
    '<img src="/other.png" alt="\u5934\u50CF \u4E8C\u7EF4\u7801" width="150" height="150">';
  for (const [html, how] of [
    ['<meta property="og:image" content="/photo.png">', 'og_image'],
    ['<img src="/photo.png" width="150" height="150">', 'top_square'],
  ]) {
    const calls = [];
    const r = await readSite({}, home, { crawl: true, name: 'Alice', fetcher: fixture({
      '/~alice/': '<main>Personal research</main>' + qr + html, '/photo.png': new Response(png(grid, 30)),
    }, calls) });
    assert.deepEqual(calls.map(([url]) => url.pathname), ['/~alice/', '/photo.png']);
    assert.deepEqual(r.images.map((im) => [im.how, im.avatar]), [[how, false]]);
  }
});

test('pagePictures aborts each original by six seconds and stops starting originals at 25 seconds', async (t) => {
  let elapsed = 0;
  const timers = [], attempted = [], shots = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    const controller = new AbortController();
    timers.push({ at: elapsed + ms, controller });
    return controller.signal;
  });
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    attempted.push(elapsed);
    const deadline = Math.min(...timers.filter(({ controller }) => !controller.signal.aborted).map(({ at }) => at));
    elapsed = deadline;
    for (const { at, controller } of timers) if (at <= elapsed) controller.abort();
    assert.equal(signal.aborted, true);
    signal.throwIfAborted();
  });
  const screenshot = Buffer.from([255, 216, 255, 192, 0, 8, 8, 0, 200, 0, 200, 3, 255, 217]).toString('base64');
  const page = {
    evaluate: async () => Array.from({ length: 6 }, (_, i) => ({ i, src: 'https://images.example/pic' + i + '.png', w: 200, h: 200 })),
    $: async (selector) => ({ screenshot: async () => { shots.push(selector); return screenshot; } }),
  };
  const pictures = await pagePictures(page, 'homepage', 6, { original: true });
  assert.deepEqual(attempted, [0, 6000, 12000, 18000, 24000]);
  assert.equal(elapsed, 25000);
  assert.equal(shots.length, 6);
  assert.equal(pictures.length, 6);
  assert.ok(pictures.every((pic) => pic.mime === 'image/jpeg' && !pic.avatar));
});

test('homepage stops on verification and rejects directories, but renders after an ordinary fetch failure', async () => {
  const home = new URL('https://lab.example/~alice/');
  let rendered = 0;
  const render = async () => { rendered++; return { html: '<main><p>Personal research</p></main>', url: home.href, pictures: [] }; };
  await assert.rejects(readSite({}, new URL('https://lab.example/faculty/'), { crawl: true }, render), { reason: 'not_personal' });
  await assert.rejects(readSite({}, home, { crawl: true, fetcher: fixture({ '/~alice/': '<title>Lab Members</title>' }) }, render), { reason: 'not_personal' });
  await assert.rejects(readSite({}, home, { crawl: true, fetcher: fixture({ '/~alice/': new Response(null, { status: 429 }) }) }, render), { reason: 'rate_limited' });
  assert.equal(rendered, 0);
  const r = await readSite({}, home, { crawl: true, fetcher: fixture({ '/~alice/': new Response(null, { status: 500 }) }) }, render);
  assert.equal(rendered, 1);
  assert.equal(r.records[0].text, 'Personal research');
});

async function storageFixture() {
  const db = new DatabaseSync(':memory:'), blobs = new Map(), puts = [], statements = [];
  db.exec(await readFile(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  const PRIV = {
    prepare(sql) {
      statements.push(sql);
      return { bind: (...vals) => ({ sql, vals, first: async () => db.prepare(sql).get(...vals), all: async () => ({ results: db.prepare(sql).all(...vals) }) }) };
    },
    async batch(list) {
      db.exec('BEGIN');
      try { for (const { sql, vals } of list) db.prepare(sql).run(...vals); db.exec('COMMIT'); }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  const CRAWL = { put: async (key, bytes) => { puts.push(key); blobs.set(key, Buffer.from(bytes)); }, head: async (key) => blobs.has(key) ? {} : null };
  return { env: { PRIV, CRAWL }, db, blobs, puts, statements };
}

test('crawl writes exact R2 body and D1 metadata, deduplicates equal images and maintains preferred avatar across platforms', async () => {
  const { env, db, blobs, puts } = await storageFixture();
  const person_id = 'p1', text = '文📗'.repeat(1050) + '\n\nNew paragraph.', url = 'https://bsky.app/profile/demo/post/id';
  const job = { person_id, platform: 'bluesky', run_id, url: 'https://bsky.app/profile/demo', verified: 'verified:sample' };
  const photo = { bytes: png(grid), src: 'https://image.example/photo.png', avatar: true, w: 60, h: 60, ext: 'png', mime: 'image/png', how: 'api' };
  await saveCrawlResult(env, job, { records: [{ kind: 'post', url, text, posted_at: fresh }], images: [photo] }, now);
  await saveCrawlResult(env, { ...job, platform: 'homepage', url: 'https://home.example' }, { images: [{ ...photo, how: 'name' }] }, now);
  await saveCrawlResult(env, { ...job, platform: 'huggingface' }, { images: [photo] }, now);
  const id = createHash('sha1').update(`p1|bluesky|post|${url}`).digest('hex').slice(0, 16);
  const sha = createHash('sha256').update(text).digest('hex'), ref = `text/${run_id}/p1/${id}.txt`;
  assert.equal(blobs.get(ref).toString('utf8'), text);
  const row = db.prepare('SELECT * FROM person_social_text').get();
  assert.deepEqual([row.source_id, row.text_ref, row.sha256, row.chars, row.origin, row.verified, row.posted_at], [id, ref, sha, [...text].length, 'prebuilt', 'verified:sample', fresh]);
  assert.equal([...row.text].length, 2000);
  assert.equal(puts.filter((k) => k.startsWith('img/')).length, 1);
  const images = db.prepare('SELECT * FROM person_social_image').all();
  assert.deepEqual(images.map((r) => [r.is_primary, r.platform, r.how]), [[1, 'homepage', 'name']]);
  assert.deepEqual(Object.values(db.prepare('SELECT state, chars, latest_at FROM person_social_status WHERE platform=\'bluesky\'').get()), ['ok', [...text].length, fresh]);
});

test('crawl redacts every supported email form and phone in both stores, then counts the saved text', async () => {
  const { env, db, blobs } = await storageFixture();
  const url = 'https://lab.example/~alice/';
  const job = { person_id: 'p1', platform: 'homepage', run_id, url, verified: 'verified:fixture' };
  const text = ['person@fixture.invalid', 'person [at] fixture [dot] invalid', 'person (at) fixture (dot) invalid', '+1 (202) 555-0100'].join('\n');
  const expected = '[email]\n[email]\n[email]\n[phone]';
  const status = await saveCrawlResult(env, job, { records: [{ kind: 'page', url, text }], avatarReason: 'rate_limited' }, now);
  const row = db.prepare('SELECT text, text_ref, sha256, chars FROM person_social_text').get();
  assert.equal(row.text, expected);
  assert.equal(blobs.get(row.text_ref).toString(), expected);
  assert.equal(row.sha256, createHash('sha256').update(expected).digest('hex'));
  assert.equal(row.chars, expected.length);
  assert.deepEqual([status.state, status.reason, status.chars], ['ok', 'rate_limited', expected.length]);
  assert.deepEqual(Object.values(db.prepare('SELECT state, reason FROM person_social_status').get()), ['ok', 'rate_limited']);
});

test('X quotes store the quote ID in the preview and the author’s exact text in R2', async () => {
  const { env, db, blobs } = await storageFixture();
  const url = 'https://x.com/fixture/status/24';
  const text = 'Author commentary';
  await saveCrawlResult(env, { person_id: 'p1', run_id: 'quote-fixture', platform: 'x', url }, {
    records: [{ kind: 'post', url, text, quoted_status_id_str: '721' }],
  });
  const saved = db.prepare('SELECT text, text_ref, chars FROM person_social_text').get();
  assert.equal(saved.text, 'quoted_status_id_str: 721\n\nAuthor commentary');
  assert.equal(blobs.get(saved.text_ref).toString(), text);
  assert.equal(saved.chars, text.length);
});

test('crawl routes authenticate, enqueue verified links only and stop a limited site while draining skipped jobs', async (t) => {
  const { env, db, statements, blobs } = await storageFixture(), data = new Map();
  db.exec(`CREATE TABLE invitee (invitee_id TEXT, author_ids TEXT); INSERT INTO invitee VALUES ('aabcdef','[]');
    CREATE TABLE author_contact (author_id TEXT, name TEXT, homepage TEXT, github TEXT, bluesky TEXT, huggingface TEXT, linkedin TEXT, x TEXT);
    INSERT INTO author_contact VALUES
    ('1','Demo','', 'https://github.com/one [verified:fixture]', 'https://bsky.app/profile/likely [likely:fixture]', '', 'https://www.linkedin.com/in/one/ [verified:fixture]', 'https://x.com/likely [likely:fixture]'),
    ('2','Another Demo','', 'https://github.com/two [verified:fixture]', '', '', 'https://www.linkedin.com/in/two/ [verified:fixture]', 'https://twitter.com/two [verified:fixture]');`);
  const storage = {
    async get(key) { return data.get(key); }, async delete(key) { return data.delete(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) data.set(k, v); else data.set(key, value); },
    async list({ prefix, limit }) { return new Map([...data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit)); },
    async transaction(fn) { return fn(this); },
  };
  const reads = [];
  const Queue = withCrawl(class { constructor() { this.ctx = { storage }; this.env = env; } }, () => ({
    async read(site, url) {
      reads.push([site, url]);
      if (site === 'linkedin') return { reason: 'login_required' };
      const email = ['contact', 'example.invalid'].join('@');
      return { records: [{ kind: 'profile', url, text: `Verbatim X bio ${email} +1 (202) 555-0148` }], reason: 'rate_limited' };
    },
    async close() {},
  }));
  const queue = new Queue();
  env.READER_KEY = 'test-fixture';
  env.CRAWL_PLATFORMS = 'homepage,github,bluesky,huggingface,linkedin,x';
  env.DRAFT = { idFromName: (name) => name, get: () => queue };
  const api = (path, { method = 'GET', body, auth = true } = {}) => crawlRoute(new Request(`https://worker.example${path}`, { method, headers: auth ? { 'x-reader-key': env.READER_KEY } : {}, body: body && JSON.stringify(body) }), env, path.split('?')[0], (r, code = 200) => Response.json(r, { status: code }));
  const enqueue = '/join/api/crawl/enqueue', body = { run_id, person_ids: ['p1', 'p2', 'aabcdef'] };
  assert.equal((await api(enqueue, { method: 'POST', body, auth: false })).status, 403);
  const oversized = { ...body, person_ids: Array.from({ length: 21 }, (_, i) => `p${i + 1}`) };
  const rejected = await api(enqueue, { method: 'POST', body: oversized });
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).max_people, 20);
  assert.deepEqual(await (await api(enqueue, { method: 'POST', body })).json(), { queued: 18, pending: 18 });
  assert.deepEqual(await (await api(enqueue, { method: 'POST', body })).json(), { queued: 0, pending: 18 });
  assert.ok(statements.filter((s) => s.startsWith('SELECT')).every((s) => !/email|SELECT \*/i.test(s)));
  assert.equal(verifiedLink('https://github.com/other [guess:fixture]'), null);
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url) => { assert.match(url, /users\/one$/); return new Response(null, { status: 429 }); });
  const result = await (await api('/join/api/crawl/run', { method: 'POST' })).json();
  assert.deepEqual(result, { processed: 16, failed: 2, pending: 2 });
  assert.deepEqual(reads, [['linkedin', 'https://www.linkedin.com/in/one/'], ['x', 'https://x.com/two']]);
  const source = db.prepare("SELECT verified, text, text_ref FROM person_social_text WHERE platform='x'").get();
  assert.equal(source.verified, 'verified:fixture');
  assert.equal(source.text, 'Verbatim X bio [email] [phone]');
  assert.equal(blobs.get(source.text_ref).toString(), source.text);
  assert.deepEqual(Object.values(db.prepare("SELECT state, reason FROM person_social_status WHERE platform='x' AND person_id='p2'").get()), ['ok', 'rate_limited']);
  assert.equal(db.prepare("SELECT reason FROM person_social_status WHERE platform='linkedin' AND person_id='p1'").get().reason, 'login_required');
  assert.equal(fetchMock.mock.callCount(), 1);
  const status = await (await api(`/join/api/crawl/status?run_id=${run_id}`)).json();
  assert.ok(status.results.some((r) => r.state === 'failed' && r.reason === 'rate_limited'));
  for (const platform of ['linkedin', 'x']) {
    assert.ok(status.results.some((r) => r.platform === platform && r.state === 'skipped' && r.reason === 'no_source'));
  }
  assert.equal(data.get(`crawl-job:${run_id}:p2:linkedin`).verified, 'verified:fixture');
  env.READER_PAUSE = '1';
  assert.equal(await crawlCron(env), undefined);
  assert.equal(reads.length, 2);
  delete env.READER_PAUSE;
  assert.deepEqual(await crawlCron(env), { processed: 1, failed: 1, pending: 1 });
  await api(enqueue, { method: 'POST', body });
  assert.deepEqual(await crawlCron(env), { processed: 0, failed: 0, pending: 1 });
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(reads.length, 3);
  assert.deepEqual(await (await api(enqueue, { method: 'POST', body: { run_id: 'another-run', person_ids: ['p1'] } })).json(), { queued: 6, pending: 7 });
  delete env.CRAWL_PLATFORMS;
  assert.deepEqual(await queue.crawlEnqueue('disabled', ['p1']), { queued: 0, pending: 7 });
  assert.deepEqual(await crawlCron(env), { processed: 0, failed: 0, pending: 7 });
  env.CRAWL_PLATFORMS = ' linkedin, x, unknown ';
  assert.deepEqual(await queue.crawlEnqueue('prod-only', ['p1']), { queued: 2, pending: 9 });
  assert.deepEqual([...data.keys()].filter((key) => key.startsWith('crawl-job:prod-only:')), [
    'crawl-job:prod-only:p1:linkedin', 'crawl-job:prod-only:p1:x',
  ]);
  const prodRound = await crawlCron(env);
  assert.ok(prodRound.processed > 0);
  assert.ok(data.has('crawl-job:another-run:p1:github'));
  assert.equal(fetchMock.mock.callCount(), 1);
});
