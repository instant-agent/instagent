import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readSocialPage } from '../social-reader.js';
import { crawlReader, runReader } from '../reader-cf.js';
import { cloudReadReady, reserveCloudRead } from '../reader-queue.js';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const DAY = 86400e3;
const LINKEDIN = 'https://www.linkedin.com/in/fixture/';
const SHARES = `${LINKEDIN}recent-activity/shares/`;
const X = 'https://x.com/fixture';

// JSON snapshots describe nodes and their selector results. The browser evaluators still run against these nodes.
function element(snapshot = {}, parent = null) {
  const node = {
    ...snapshot.attrs,
    innerText: snapshot.text || '',
    childNodes: (snapshot.textNodes || []).map((textContent) => ({ nodeType: 3, textContent })),
    getClientRects: () => snapshot.hidden ? [] : [{}],
    getAttribute: (name) => snapshot.attrs?.[name] ?? null,
    closest: (selector) => snapshot.scope?.[selector] ? element(snapshot.scope[selector]) : snapshot.closest?.includes(selector) ? parent : null,
    querySelector: (selector) => node.querySelectorAll(selector)[0] || null,
    querySelectorAll: (selector) => (snapshot.nodes?.[selector] || []).map((child) => elementFor(child)),
  };
  const children = new Map();
  function elementFor(child) {
    if (!children.has(child)) children.set(child, element(child, node));
    return children.get(child);
  }
  return node;
}

class FixturePage extends EventEmitter {
  constructor(routes) { super(); this.routes = routes; this.visits = []; }
  async goto(url) {
    assert.ok(this.routes[url], `No navigation fixture for ${url}`);
    this.visits.push(url);
    this.address = this.routes[url].redirect || url;
    this.fixture = this.routes[url];
    for (const response of this.fixture.responses || []) this.emit('response', response);
    if (this.fixture.gotoError) throw this.fixture.gotoError;
    const status = this.fixture.status || 200;
    return { status: () => status, ok: () => status < 300, headers: () => ({}) };
  }
  url() { return this.address; }
  async setCookie() {}
  async close() {}
  async evaluate(fn, ...args) {
    if (typeof args[0] === 'string') return this.fixture.pictures || [];
    const document = { ...element(this.fixture.dom), title: this.fixture.title, body: element({ text: this.fixture.body }) };
    const window = { scrollBy() {} };
    // Puppeteer serializes callbacks into the browser context. Run the same JS with the fixture's globals.
    const run = Function('document', 'window', 'setTimeout', 'args', `return (${fn})(...args)`);
    return run(document, window, (done) => done(), args);
  }
}

const role = (title, dates) => ({ nodes: {
  'time, .pvs-entity__caption-wrapper, [data-testid="experience-dates"]': [{ text: dates, closest: ['li, [data-testid="experience-item"]'] }],
  '.t-bold [aria-hidden="true"], [data-testid="experience-title"], h3': [{ text: title }],
} });
const ABOUT = { nodes: { '.inline-show-more-text, [class*="show-more-less-text"], [data-testid="about-text"]': [{ text: 'Research on reliable systems.\nOpen tools.' }] } };
const EXPERIENCE = { nodes: { 'li, [data-testid="experience-item"]': [role('Research Scientist', '2022 – Present'), role('Former Intern', '2019 – 2020')] } };
const PROFILE = { dom: { nodes: { main: [{ nodes: {
  section: [{ nodes: { '.text-body-medium, .top-card-layout__headline, [data-testid="headline"]': [{ text: 'Researcher at Fixture Lab' }] } }],
  '#about': [{ scope: { section: ABOUT } }],
  '#experience': [{ scope: { section: EXPERIENCE } }],
} }] } } };

const liPost = (id, audience, body, date, hidden = false, actor = '/in/FIXTURE/', header = null) => ({
  hidden, attrs: { 'data-urn': `urn:li:activity:${id}` }, nodes: {
    '.update-components-header, .feed-shared-header, [data-testid="reposted-header"]': header ? [{ text: header }] : [],
    '.update-components-actor, .feed-shared-actor, [data-testid="post-actor"]': actor ? [{ nodes: {
      'a[href*="/in/"]': [{ attrs: { href: actor } }],
    } }] : [],
    '[data-visibility], .update-components-actor__sub-description': audience ? [{ attrs: { 'data-visibility': audience } }] : [],
    '.update-components-text, .feed-shared-update-v2__description, [data-testid="post-text"]': [{ text: body }],
    time: [{ attrs: { dateTime: date } }],
  },
});
const shares = (...posts) => ({ dom: { nodes: { 'main [data-urn*="urn:li:activity:"], main [data-testid="feed-update"]': posts } } });

const tweet = (id, { author = 'Fixture', text = `Post ${id}`, at = NOW - DAY, legacy = {}, socialContext, entryId } = {}) => ({
  entryId: entryId || `tweet-${id}`,
  content: { itemContent: { socialContext, tweet_results: { result: { rest_id: String(id), core: { user_results: { result: { core: { screen_name: author } } } },
    legacy: { full_text: text, created_at: typeof at === 'number' ? new Date(at).toUTCString() : at, ...legacy },
  } } } },
});
const xResponse = (entries, status = 200) => ({
  url: () => 'https://x.com/i/api/graphql/fixture/UserTweets',
  status: () => status, ok: () => status === 200, headers: () => ({}),
  json: async () => ({ data: { user: { result: { timeline_v2: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } } } }),
});
const xProfile = (...responses) => ({ dom: { nodes: { 'main [data-testid="UserDescription"]': [{ text: 'Verbatim X bio' }] } }, responses });

// Synthetic fields follow the UserOriginalsTimeline response observed on the profile's Posts tab.
const originalsResponse = (instructions, options = {}) => ({
  ...xResponse([], options.status),
  url: () => 'https://x.com/i/api/graphql/synthetic/UserOriginalsTimeline?variables=%7B%7D',
  json: options.json || (async () => ({ data: { user: { result: {
    __typename: 'User', timeline: { timeline: { instructions, metadata: {} } },
  } } } })),
});

const xDomCard = (id, { author = 'FiXtUrE', text = `DOM ${id}`, date = new Date(NOW - DAY).toISOString(), context, replyTo, quote } = {}) => {
  const profile = (handle) => ({ attrs: { href: `/${handle}` } });
  return { nodes: {
    '[data-testid="User-Name"]': [{ nodes: {
      'a[href]': [profile(author)],
      'time[datetime]': date ? [{ attrs: { dateTime: date }, scope: { 'a[href]': { attrs: { href: `/${author}/status/${id}` } } } }] : [],
    } }],
    '[data-testid="socialContext"]': context ? [{ text: context }] : [],
    'div, span': replyTo ? [{ textNodes: ['Replying to '], scope: { div: { nodes: { 'a[href]': [profile(replyTo)] } } } }] : [],
    '[data-testid="tweetText"]': [
      ...(text ? [{ text }] : []),
      ...(quote ? [{ text: quote, scope: { 'div[role="link"]': {} } }] : []),
    ],
  } };
};

test('LinkedIn extracts headline, about and present roles, then reads only visible public shares', async () => {
  const page = new FixturePage({ [LINKEDIN]: PROFILE, [SHARES]: shares(
    liPost(10, 'Anyone', 'Public post', '2026-11-28T12:00:00Z'),
    liPost(11, 'Connections', 'Restricted post', '2026-11-27T12:00:00Z'),
    liPost(12, 'Public', 'Hidden post', null, true),
    liPost(13, null, 'Unknown audience', null),
    liPost(14, 'Public', 'Another public post', '3w'),
    liPost(15, 'Public', 'Another author', null, false, '/in/other/'),
    liPost(16, 'Public', 'Shared by this author', null, false, '/in/fixture/', 'Fixture reposted this'),
    liPost(17, 'Public', 'Unknown author', null, false, null),
    liPost(18, 'Public', 'Off-site actor', null, false, 'https://bad.example/in/fixture/'),
  ) });
  const result = await readSocialPage(page, 'linkedin', LINKEDIN, { reserveActivity: async () => true });
  assert.deepEqual(result.records.map((r) => [r.kind, r.text, r.posted_at]), [
    ['profile', 'Researcher at Fixture Lab\n\nResearch on reliable systems.\nOpen tools.\n\nResearch Scientist', undefined],
    ['post', 'Public post', '2026-11-28T12:00:00.000Z'], ['post', 'Another public post', undefined],
  ]);
  assert.deepEqual(page.visits, [LINKEDIN, SHARES]);
});

test('LinkedIn keeps the profile when shares are inaccessible or the page budget is unavailable', async () => {
  for (const reserve of [true, false]) {
    const page = new FixturePage({ [LINKEDIN]: PROFILE, ...(reserve ? { [SHARES]: { status: 403 } } : {}) });
    const result = await readSocialPage(page, 'linkedin', LINKEDIN, { reserveActivity: async () => reserve });
    assert.deepEqual(result.records.map((r) => r.kind), ['profile']);
    assert.equal(result.reason, undefined);
    assert.deepEqual(page.visits, reserve ? [LINKEDIN, SHARES] : [LINKEDIN]);
  }
});

test('X timeline keeps only dated originals by the verified handle within 90 days', async () => {
  const page = new FixturePage({ [X]: xProfile(xResponse([
    tweet(1), tweet(2, { author: 'Different' }), tweet(3, { socialContext: { contextType: 'Retweet' } }),
    tweet(4, { legacy: { retweeted_status_result: {} } }), tweet(5, { entryId: 'repost-5' }),
    tweet(6, { legacy: { in_reply_to_status_id_str: '720', in_reply_to_screen_name: 'different' } }),
    tweet(7, { at: NOW - 90 * DAY }), tweet(8, { at: NOW - 90 * DAY - 1000 }),
    tweet(9, { at: 'yesterday' }), tweet(10, { at: NOW + DAY }), tweet(11, { socialContext: { contextType: 'Pin' } }),
  ])) });
  const result = await readSocialPage(page, 'x', X, { now: NOW });
  assert.deepEqual(result.records.map((r) => r.text), ['Verbatim X bio', 'Post 1', 'Post 11', 'Post 7']);
  assert.equal(result.records[1].url, `${X}/status/1`);
  assert.equal(Date.parse(result.records.at(-1).posted_at), NOW - 90 * DAY);
  assert.equal(page.listenerCount('response'), 0);
});

test('X reads the observed UserOriginalsTimeline for a twitter.com source and verifies ownership', async () => {
  const source = 'https://twitter.com/fiXture/?ref_src=fixture';
  const canonical = 'https://x.com/fiXture';
  const pinned = tweet(31, { at: NOW - 50 * DAY, socialContext: { contextType: 'Pin' } });
  const thread = tweet(32, { at: NOW - 2 * DAY, legacy: { in_reply_to_screen_name: 'FIXTURE', in_reply_to_status_id_str: '31' } });
  const item = thread.content.itemContent;
  item.tweet_results.result = { __typename: 'TweetWithVisibilityResults', tweet: item.tweet_results.result };
  const quote = tweet(33, { text: 'My note https://t.co/fake', legacy: {
    is_quote_status: true, quoted_status_id_str: '721', quoted_status_permalink: { url: 'https://t.co/fake' },
  } });
  quote.content.itemContent.tweet_results.result.quoted_status_result = { result: { rest_id: '721', legacy: { full_text: 'Quoted text' } } };
  const page = new FixturePage({ [canonical]: xProfile(originalsResponse([
    { type: 'TimelineClearCache' },
    { type: 'TimelinePinEntry', entry: pinned },
    { type: 'TimelineAddEntries', entries: [
      pinned, quote,
      { entryId: 'profile-conversation-31', content: { entryType: 'TimelineTimelineModule', items: [{ entryId: thread.entryId, item: { itemContent: item } }] } },
      tweet(34, { socialContext: { contextType: 'Retweet' } }),
      tweet(35, { legacy: { in_reply_to_screen_name: 'SomeoneElse', in_reply_to_status_id_str: '40' } }),
      tweet(36, { at: NOW - 91 * DAY }),
      tweet(37, { at: 'missing date' }),
    ] },
  ])) });
  const { records, reason } = await readSocialPage(page, 'x', source, { now: NOW });
  assert.equal(reason, undefined);
  assert.deepEqual(page.visits, [canonical]);
  assert.deepEqual(records, [
    { kind: 'profile', url: source, text: 'Verbatim X bio' },
    { kind: 'post', url: `${canonical}/status/33`, text: 'My note', posted_at: new Date(NOW - DAY).toISOString(), quoted_status_id_str: '721' },
    { kind: 'post', url: `${canonical}/status/32`, text: 'Post 32', posted_at: new Date(NOW - 2 * DAY).toISOString() },
    { kind: 'post', url: `${canonical}/status/31`, text: 'Post 31', posted_at: new Date(NOW - 50 * DAY).toISOString() },
  ]);
});

test('X falls back to visible DOM cards when GraphQL JSON is unavailable', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const read304 = t.mock.fn(async () => null);
  const cards = [
    xDomCard(1, { context: 'Pinned post', date: new Date(NOW - 30 * DAY).toISOString() }),
    xDomCard(2, { context: 'Fixture reposted' }),
    xDomCard(3, { replyTo: 'AnotherAuthor' }),
    xDomCard(4, { replyTo: 'fixture' }),
    xDomCard(5, { text: 'My comment', quote: 'Quoted text' }),
    xDomCard(6, { text: '', quote: 'Only quoted text' }),
    xDomCard(7, { date: new Date(NOW - 91 * DAY).toISOString() }),
    xDomCard(8, { date: null }),
    xDomCard(9, { author: 'SomebodyElse' }),
  ];
  for (const options of [
    { json: async () => { throw new Error('Synthetic unavailable body'); } },
    { status: 304, json: read304 },
  ]) {
    const route = xProfile(originalsResponse([], options));
    route.dom.nodes['article[data-testid="tweet"]'] = cards;
    const page = new FixturePage({ [X]: route });
    const { records, reason } = await readSocialPage(page, 'x', X, { now: NOW });
    assert.equal(reason, undefined);
    assert.deepEqual(records.filter((r) => r.kind === 'post').map(({ url, text, posted_at }) => [url, text, posted_at]), [
      [`${X}/status/4`, 'DOM 4', new Date(NOW - DAY).toISOString()],
      [`${X}/status/5`, 'My comment', new Date(NOW - DAY).toISOString()],
      [`${X}/status/1`, 'DOM 1', new Date(NOW - 30 * DAY).toISOString()],
    ]);
  }
  assert.equal(read304.mock.callCount(), 0);
  assert.deepEqual(log.mock.calls.map(({ arguments: [record] }) => [record.event, record.code, record.count]), [
    ['crawl.x_timeline_fallback', 'body_unavailable', 3],
    ['crawl.x_timeline_fallback', 'not_modified', 3],
  ]);
});

test('X prefers even an empty authoritative timeline over DOM cards', async () => {
  const route = xProfile(originalsResponse([{ type: 'TimelineAddEntries', entries: [] }]));
  route.dom.nodes['article[data-testid="tweet"]'] = [xDomCard(1)];
  const { records } = await readSocialPage(new FixturePage({ [X]: route }), 'x', X, { now: NOW });
  assert.deepEqual(records.map((r) => r.kind), ['profile']);
});

test('X returns at most 20 newest originals and deduplicates timeline responses', async () => {
  const entries = Array.from({ length: 22 }, (_, i) => tweet(i + 1, { at: NOW - (22 - i) * DAY }));
  const page = new FixturePage({ [X]: xProfile(xResponse(entries), xResponse(entries.slice(-5))) });
  const { records } = await readSocialPage(page, 'x', X, { now: NOW });
  assert.deepEqual(records.filter((r) => r.kind === 'post').map((r) => r.text), Array.from({ length: 20 }, (_, i) => `Post ${22 - i}`));
});

test('selected default avatars are recorded without saving other people’s images', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('No avatar fetch expected'));
  for (const [site, url, src] of [
    ['linkedin', LINKEDIN, 'https://static.licdn.com/default.png'],
    ['x', X, 'https://pbs.twimg.com/default_profile_images/fixture_normal.png'],
  ]) {
    const pictures = [{ src, selected: true, w: 200, h: 200 }, { src: 'https://other.example/portrait.png', w: 240, h: 240 }];
    const page = new FixturePage({ [url]: { pictures } });
    const result = await readSocialPage(page, site, url);
    assert.equal(result.avatarReason, 'default_avatar');
    assert.deepEqual(result.images, []);
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('X requests the high-resolution selected avatar', async (t) => {
  const jpg = Buffer.from([255, 216, 255, 192, 0, 8, 8, 0, 200, 0, 200, 3, 255, 217]);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(jpg));
  const pictures = [{ src: 'https://pbs.twimg.com/profile_images/fixture_200x200.jpg', selected: true, w: 200, h: 200 }];
  const result = await readSocialPage(new FixturePage({ [X]: { pictures } }), 'x', X, { now: NOW });
  assert.equal(result.images[0].src, 'https://pbs.twimg.com/profile_images/fixture_400x400.jpg');
  assert.equal(fetchMock.mock.calls[0].arguments[0], result.images[0].src);
  assert.equal(result.images[0].how, 'site_selector');
  assert.equal(result.images[0].avatar, true);
});

test('a blocked LinkedIn avatar preserves profile text and stops activity browsing', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  const pictures = [{ src: 'https://media.licdn.com/portrait.jpg', selected: true, w: 200, h: 200 }];
  const page = new FixturePage({ [LINKEDIN]: { ...PROFILE, pictures } });
  const result = await readSocialPage(page, 'linkedin', LINKEDIN, {
    reserveActivity: () => assert.fail('No activity request after an avatar rate limit'),
  });
  assert.equal(result.reason, 'rate_limited');
  assert.equal(result.records.length, 1);
  assert.match(result.records[0].text, /Researcher at Fixture Lab/);
  assert.equal(result.images, undefined);
  assert.deepEqual(page.visits, [LINKEDIN]);
});

test('LinkedIn 999 pauses both actual queue budgets before another crawl profile can run', async () => {
  const records = new Map(), paused = [], browsed = [];
  const storage = { get: async (key) => records.get(key), put: async (key, value) => records.set(key, value), transaction(fn) { return fn(this); } };
  const env = {
    BROWSER: {}, READER_LOCAL_SITES: '-',
    READER_COOKIES: JSON.stringify({ linkedin: [{ name: 'fixture', value: 'offline' }] }),
    READER_COOKIES_B: JSON.stringify({ linkedin: [{ name: 'fixture', value: 'offline' }] }),
  };
  const queue = {
    crawlReadReady: (site, line) => cloudReadReady(storage, env, site, line, NOW),
    reserveCrawlRead: (site, line) => reserveCloudRead(storage, env, site, line, NOW),
    pause: async (site, ms, lines) => {
      paused.push([site, ms, lines]);
      for (const line of lines) records.set(`pause:${line === 'a' ? '' : `${line}:`}${site}`, NOW + ms);
    },
  };
  env.DRAFT = { idFromName: name => name, get: name => { assert.equal(name, '_reader'); return queue; } };
  const reader = crawlReader(env, {
    clock: () => NOW,
    openBrowser: async () => ({ close: async () => {}, newPage: async () => {
      const page = new FixturePage({ [LINKEDIN]: { status: 999 } });
      browsed.push(page.visits);
      return page;
    } }),
  });
  try {
    assert.equal((await reader.read('linkedin', LINKEDIN, NOW + 180e3)).reason, 'rate_limited');
    assert.deepEqual(paused, [['linkedin', 12 * 3600e3, ['a', 'b']]]);
    assert.equal(await reader.read('linkedin', LINKEDIN, NOW + 180e3), null);
    assert.deepEqual(browsed, [[LINKEDIN]]);
  } finally { await reader.close(); }
});

test('login redirects and X timeline 429 stop before any follow-up', async () => {
  const linkedin = new FixturePage({ [LINKEDIN]: { redirect: 'https://www.linkedin.com/authwall' } });
  assert.equal((await readSocialPage(linkedin, 'linkedin', LINKEDIN, { reserveActivity: () => assert.fail('No shares after a wall') })).reason, 'login_required');
  for (const response of [xResponse([], 429), originalsResponse([], { status: 429 })]) {
    const route = xProfile(response);
    route.dom.nodes['article[data-testid="tweet"]'] = [xDomCard(1)];
    const { records, reason } = await readSocialPage(new FixturePage({ [X]: route }), 'x', X, { now: NOW });
    assert.equal(reason, 'rate_limited');
    assert.deepEqual(records, []);
  }
});


test('timeouts still extract the loaded profile and shares, and check for a wall', async () => {
  const gotoError = Object.assign(new Error('fixture navigation failed'), { name: 'TimeoutError' });
  const page = new FixturePage({
    [LINKEDIN]: { ...PROFILE, gotoError },
    [SHARES]: { ...shares(liPost(21, 'Public', 'Loaded before timeout', null)), gotoError },
  });
  const result = await readSocialPage(page, 'linkedin', LINKEDIN, { reserveActivity: async () => true });
  assert.equal(result.reason, undefined);
  assert.deepEqual(result.records.map((record) => record.kind), ['profile', 'post']);
  const wall = new FixturePage({ [LINKEDIN]: { gotoError, body: 'Verify you are human' } });
  assert.equal((await readSocialPage(wall, 'linkedin', LINKEDIN)).reason, 'rate_limited');
});

test('an extraction error rechecks the current URL for a new wall and logs only an error code', async (t) => {
  const printed = t.mock.method(console, 'warn', () => {});
  const page = new FixturePage({ [LINKEDIN]: PROFILE });
  const evaluate = page.evaluate.bind(page);
  page.evaluate = (fn, ...args) => {
    if (fn.name !== 'linkedInProfile') return evaluate(fn, ...args);
    page.address = 'https://www.linkedin.com/authwall';
    throw new Error('sensitive-fixture-marker');
  };
  assert.equal((await readSocialPage(page, 'linkedin', LINKEDIN)).reason, 'login_required');
  const log = JSON.stringify(printed.mock.calls.map((call) => call.arguments));
  assert.match(log, /page_error/);
  assert.doesNotMatch(log, /sensitive-fixture-marker/);
});

test('X keeps self-thread replies by ID or handle and removes only a quote permalink', async () => {
  const quote = tweet(24, { text: 'My comment https://t.co/ordinary https://t.co/quote', legacy: {
    quoted_status_id_str: '721', quoted_status_permalink: { url: 'https://t.co/quote' },
  } });
  quote.content.itemContent.tweet_results.result.quoted_status_result = { result: { legacy: { full_text: 'Someone else’s text' } } };
  const page = new FixturePage({ [X]: xProfile(xResponse([
    tweet(21, { legacy: { in_reply_to_status_id_str: '720', in_reply_to_user_id_str: '12', user_id_str: '12' } }),
    tweet(22, { legacy: { in_reply_to_status_id_str: '720', in_reply_to_screen_name: 'Fixture' } }),
    tweet(23, { legacy: { in_reply_to_status_id_str: '720', in_reply_to_user_id_str: '15', user_id_str: '12', in_reply_to_screen_name: 'Fixture' } }),
    quote,
    tweet(25, { text: 'Keep https://t.co/ordinary', legacy: { quoted_status_id_str: '721', quoted_status_permalink: { url: 'https://t.co/quote' } } }),
  ])) });
  const { records } = await readSocialPage(page, 'x', X, { now: NOW });
  assert.deepEqual(records.filter((r) => r.kind === 'post').map((r) => [r.text, r.quoted_status_id_str]), [
    ['Post 21', undefined], ['Post 22', undefined], ['My comment https://t.co/ordinary', '721'], ['Keep https://t.co/ordinary', '721'],
  ]);
});

test('crawl yields before launching a browser for Join work and keeps a failed browser start retryable', async (t) => {
  const printed = t.mock.method(console, 'warn', () => {});
  const data = new Map([['q', [{ site: 'linkedin' }]]]);
  const storage = { get: async (key) => data.get(key) };
  const env = { BROWSER: {}, READER_COOKIES: JSON.stringify({ linkedin: [{ name: 'fixture', value: 'offline' }] }) };
  let starts = 0;
  const queue = {
    crawlReadReady: (site, line) => cloudReadReady(storage, env, site, line, NOW),
    reserveCrawlRead: () => assert.fail('launch did not succeed'),
  };
  env.DRAFT = { idFromName: (name) => name, get: () => queue };
  const reader = crawlReader(env, { clock: () => NOW, openBrowser: async () => { starts++; throw new Error('sensitive-fixture-marker'); } });
  assert.equal(await reader.read('linkedin', LINKEDIN, NOW + 180e3), null);
  assert.equal(starts, 0);
  data.delete('q');
  assert.equal(await reader.read('linkedin', LINKEDIN, NOW + 180e3), null);
  assert.equal(await reader.read('linkedin', LINKEDIN, NOW + 180e3), null);
  assert.equal(starts, 1);
  assert.equal(data.size, 0);
  const log = JSON.stringify(printed.mock.calls.map((call) => call.arguments));
  assert.match(log, /launch_error/);
  assert.doesNotMatch(log, /sensitive-fixture-marker/);
  await reader.close();
});

test('Join challenges pause all active lines for LinkedIn and X', async () => {
  for (const [site, url, status] of [['linkedin', LINKEDIN, 999], ['x', X, 429]]) {
    const paused = [], jobs = [{ draft: 'fixture', iid: '1', site, url }];
    const queue = {
      giveUp: async () => [], lease: async ({ line }) => ({ job: line === 'a' ? jobs.shift() : null }),
      pause: async (...args) => paused.push(args), unlease: async () => {},
    };
    const cookies = JSON.stringify({ [site]: [{ name: 'fixture', value: 'offline' }] });
    const env = {
      BROWSER: {}, READER_COOKIES: cookies, READER_COOKIES_B: cookies,
      DRAFT: { idFromName: (name) => name, get: () => queue },
    };
    const out = await runReader(env, {
      lanes: 1, idleMs: 0, openBrowser: async () => ({
        newPage: async () => new FixturePage({ [url]: { status } }), close: async () => {},
      }),
    });
    assert.deepEqual(paused, [[site, 12 * 3600e3, ['a', 'b']]]);
    assert.equal(out.log[0].challenge, true);
  }
});
