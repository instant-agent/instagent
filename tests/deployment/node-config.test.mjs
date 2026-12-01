import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NODE_PLUGINS, nodeConf, nodesWith } from '../../relink-relay/live/node-config.js';
import { PC_DB, PC_VEC } from '../../relink-relay/live/public-context.js';

// An event is data (relink-relay/live/node-config.js, 11-21, the user: "不能写死…所有的欢迎语、上下文公共库，都只是插件，都可以配置的").
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('each event brings its own name, page welcome, library and way in', () => {
  assert.equal(nodeConf('aie-shanghai-2026').name, 'AIE Shanghai');
  assert.equal(nodeConf('aie-shanghai-2026').page.welcome, 'Welcome to AI Engineer Shanghai');
  assert.equal(nodeConf('aie-shanghai-2026').join, 'open');
  const n = nodeConf('neurips-2026');
  assert.equal(n.join, 'invite');
  assert.equal(n.page, undefined);            // its page's welcome is not AIE's; none is claimed until it is written here
  assert.equal(n.library.db, 'PC_NEURIPS');
  assert.deepEqual(Object.keys(n.library.venues), ['Sydney', 'Atlanta', 'Paris']);
  assert.deepEqual(nodesWith((c) => c.join === 'invite'), ['neurips-2026']);
});

test('the node record in KV lays over the entry, and describes an event the code has never heard of', () => {
  const n = nodeConf('neurips-2026', { page: { welcome: 'Welcome to NeurIPS 2026' }, library: { source: 'neurips.cc (official)' }, join: 'open' });
  assert.equal(n.page.welcome, 'Welcome to NeurIPS 2026');
  assert.equal(n.library.db, 'PC_NEURIPS');   // parts not named keep the entry's
  assert.equal(n.library.source, 'neurips.cc (official)');
  assert.equal(n.join, 'open');
  const x = nodeConf('icml-2027', { name: 'ICML 2027', join: 'invite', library: { db: 'PC_ICML', venues: { Seoul: [9, 'Seoul time (KST)'] } } });
  assert.equal(x.name, 'ICML 2027'); assert.equal(x.join, 'invite'); assert.equal(x.library.db, 'PC_ICML');
  assert.equal(nodeConf('some-event').join, 'open');
});

test('the shared code reads the entries instead of naming events', () => {
  assert.deepEqual(PC_DB, { 'neurips-2026': 'PC_NEURIPS' });
  assert.deepEqual(PC_VEC, { 'neurips-2026': 'PC_NEURIPS_VEC' });
  assert.match(src, /var NET_NAMES = Object\.fromEntries\(Object\.entries\(NODE_PLUGINS\)/);
  assert.ok(!src.includes('"Welcome to AI Engineer Shanghai\\": programme'));
  assert.match(src, /const page = nodeConf\(node, \(await nodeState\(env\)\.catch\(\(\) => null\)\)\?\.desc\?\.\[node\]\)\.page;/);
  const pc = readFileSync(new URL('../../relink-relay/live/public-context.js', import.meta.url), 'utf8');
  assert.ok(!/official(?: programme)?, neurips\.cc/.test(pc));
});

// 11-29, the user on NeurIPS people in the test environment getting AIE Shanghai's "you're connected" picture
test('the picture two connected people get is the event\'s own part: AIE Shanghai has one, NeurIPS and the test nodes none', () => {
  assert.equal(nodeConf('aie-shanghai-2026').connPicture, true);
  assert.equal(nodeConf('neurips-2026').connPicture, false);
  assert.equal(nodeConf('sim-lab').connPicture, false);
  assert.equal(nodeConf('some-event').connPicture, false);
  assert.equal(nodeConf('some-event', { connPicture: true }).connPicture, true);   // a KV record can give an event one
  const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
  const on = new Function('nodeState', 'nodeConf', 'isChatKey', 'NODE_DEFAULT', '__name', `${cut('async function connNodeConf(', '__name(connVia')}\nreturn { connPictureOn, connVia };`);
  // the relay's default event is NeurIPS (network/scope.js NODE_DEFAULT); ann is at NeurIPS and AIE Shanghai, cy and dee only
  // at AIE Shanghai (11-29, the user: "neu 不需要出匹配卡片"): anyone at NeurIPS gets no picture, a pair only AIE holds gets AIE's
  const ns = { ids: ['neurips-2026', 'aie-shanghai-2026'], members: { 'neurips-2026': new Map([['ann', {}], ['bo', {}]]), 'aie-shanghai-2026': new Map([['ann', {}], ['cy', {}], ['dee', {}]]) }, desc: {} };
  const { connPictureOn: f, connVia: via } = on(async () => ns, nodeConf, (k) => /^\+/.test(k), 'neurips-2026', () => {});
  // a line passed on between two NeurIPS people says "(via instagent)"; AIE Shanghai's stays "(via a network)"
  assert.equal(nodeConf('neurips-2026').via, 'instagent');
  assert.equal(nodeConf('sim-lab').via, 'instagent');
  assert.match(src, /\\n\\n\(via \$\{await connVia\(env, \{ pk: me\.pk, handle: me\.handle \}, \{ pk: to \}\)\}\)`/);
  return Promise.all([
    f({}, { pk: 'ann' }, { pk: 'bo' }).then((v) => assert.equal(v, false)),            // both at NeurIPS
    f({}, { pk: 'ann' }, { pk: 'cy' }).then((v) => assert.equal(v, false)),            // one at NeurIPS, both at AIE: still no picture
    f({}, { pk: 'cy' }, { pk: 'dee' }).then((v) => assert.equal(v, true)),             // a pair only AIE Shanghai holds
    f({}, { pk: 'cy' }, { pk: 'c:+1555' }).then((v) => assert.equal(v, false)),        // a chat contact is in the default event
    on(async () => null, nodeConf, () => false, 'neurips-2026', () => {}).connPictureOn({}, { pk: 'ann' }, { pk: 'bo' }).then((v) => assert.equal(v, true)),
    via({}, { pk: 'ann' }, { pk: 'bo' }).then((v) => assert.equal(v, 'instagent')),
    via({}, { pk: 'cy' }, { pk: 'dee' }).then((v) => assert.equal(v, 'a network')),
  ]);
});
