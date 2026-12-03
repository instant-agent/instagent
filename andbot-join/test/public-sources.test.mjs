import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { readGitHub, readLink, readSite } from '../material-reader.js';
import { pagePictures } from '../page-pictures.js';
import { pickPictures, htmlPictureCandidates, defaultAvatar, githubIdenticon, largerPicture } from '../social-pictures.js';
import { readGitHubSource, readBlueskySource, readHuggingFaceSource } from '../sources-api.js';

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


