// neu.rip Summon a cluster (11-27, the user: "就是一句话…设有多少人都爱设不设…在 mutual 里面定着自己发的"): one line posted at once
// through /conn/gather with Mutuals first and an optional size; own Summons pinned in Mutual; gather items never drawn as people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('a failed Summon stays in the form without starting an A2A or repeating an unchanged request', async () => {
  const code = page.slice(page.indexOf('  function gCreate('), page.indexOf('  function gLoad('));
  const sent = [], tables = [], applied = [], steps = [], messages = [];
  const sheet = { isConnected: true, attrs: new Map(), remove() { this.isConnected = false; },
    getAttribute(k) { return this.attrs.get(k); }, setAttribute(k,v) { this.attrs.set(k,v); },
    removeAttribute(k) { this.attrs.delete(k); }, querySelector(s) {
      return s === '.hs-in' ? { appendChild: v => messages.push(v) } : messages.at(-1);
    } };
  const results = [];
  const ctx = vm.createContext({
    todo: { querySelector: () => sheet }, document: { createElement: () => ({ setAttribute() {} }) },
    L: (zh, en) => en, GNOPE: {}, GSEL: ['fixture-peer'],
    gPost: async (path, body) => { sent.push([path, [...body.invite]]); return await results.shift(); },
    makeTable: text => tables.push(text), lsSet: (...args) => steps.push(args),
    gApply: g => applied.push(g.id), paintTodo() {}, gOpen() {},
  });
  const create = vm.runInContext(code + '\ngCreate', ctx);
  const form = { title: 'Fixture walk', invite: ['fixture-peer'] };
  results.push({ error: 'offline' });
  await create(form);
  assert.deepEqual(tables, []);
  assert.equal(sheet.isConnected, true);
  assert.ok(messages.at(-1)?.textContent);
  assert.deepEqual(steps, []);
  results.push({ error: 'not_picked', handles: ['fixture-unrelated'] });
  await create(form);
  assert.equal(sent.length, 2);
  let finish;
  results.push({ error: 'not_picked', handles: ['fixture-peer'] }, new Promise(resolve => { finish = resolve; }));
  const submitted = create(form);
  await create(form); // an accidental second click while the first POST is pending
  finish({ g: { id: 'fixture-id' } });
  await submitted;
  assert.deepEqual(sent.slice(2), [['/conn/gather', ['fixture-peer']], ['/conn/gather', []]]);
  assert.deepEqual(applied, ['fixture-id']);
  assert.deepEqual(steps, [['nr-step3', true]]);
  assert.equal(sheet.isConnected, false);
});
test('a line posts a gathering with mutuals_first and an optional size', () => {
  assert.match(page, /gCreate\(\{ line: line, size: szn && szn < 20 \? szn : undefined, invite: inv, mutuals_first: true, where: wh \|\| undefined \}\)/);
  assert.match(page, /gPost\('\/conn\/gather', d\)/);
  assert.match(page, /var GSTOPS = \[0, 1, 2, 3, 4, 6, 8, 12, 20\];/);
});
test('gather items stay out of the people groups and own ones are pinned', () => {
  assert.match(page, /if \(!it \|\| it\.kind === 'gather'\) return; var g = STICK\[id\]/);
  assert.match(page, /var pinG = gathers\(\)\.filter\(function\(it\)\{ return \(it\.g \|\| \{\}\)\.mine === 'owner'; \}\);/);
});
test('the roles get their actions: go / not, ask, let / skip, say', () => {
  for (const a of ['data-gact="go"', 'data-gact="not"', 'data-gask=', 'data-glet=', 'data-gskip=', 'data-gsay=']) assert.ok(page.includes(a), a);
});
test('invites by name go through /conn/gather/invite; a Mutual made by a Summon says via (11-27)', () => {
  assert.match(page, /gPost\('\/conn\/gather\/invite', \{ gid: gid0, handles: \[gin\.dataset\.ginv\] \}\)/);
  assert.match(page, /function viaOf\(r\)\{ var it = r\.conn \|\| \{\}; if \(it\.how !== 'gather'\) return '';/);
});

test('Summon sheets (11-27 notes): one Mutual button opens a see-through list, faces open the list, no Knock in +, Clusters', () => {
  assert.match(page, /function gMutBtn\(ctx, skip\)/);
  assert.match(page, /function gPov\(ctx, skip\)/);
  assert.match(page, /'<div class="glist" hidden>'/);
  assert.match(page, /data-gfaces aria-expanded="false"/);
  assert.match(page, /gPost\('\/conn\/gather\/invite', \{ gid: ctx2, handles: hs \}\)/);
});
