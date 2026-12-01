import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaTool } from '../../relink-relay/live/agenda.js';

// 11-29: a mail sent by name goes only to an address that person gave the sender (every contact defaults to "ask");
// otherwise they are asked. Fictional people; the person agents and the mail service are stand-ins.
function envOf(people) {
  const sent = [], asked = [];
  const PERSON = { idFromName: (h) => h, get: (h) => ({ contactsFor: async (asker, _n, q) => {
    const p = people[h]; asked.push([h, asker, q]);
    return { given: p.open.includes(asker) ? [{ kind: 'email', value: p.email }] : [], asked: p.open.includes(asker) ? 0 : 1, held: p.open.includes(asker) ? 0 : 1 };
  } }) };
  const dir = Object.entries(people).map(([handle, p]) => ({ handle, name: p.name, affiliation: p.aff }));
  const env = { CONNECT: { sendMail: async (owner, m) => (sent.push([owner, m.to]), { via: 'gmail' }) }, PERSON, RL: { get: async (k) => (k === 'dir' ? dir : null) } };
  return { env, sent, asked };
}
const send = (env, a) => agendaTool(env, 'mail_send', { subject: 'Hi', text: 'Hello', ...a }, { contact: 'web-me', me: 'me-bot' });

test('by name: the address that person gave the sender, never one they did not', async () => {
  const { env, sent, asked } = envOf({ ann: { name: 'Ann Lee', aff: 'Lab A', email: 'ann@lab.example', open: ['me-bot'] } });
  const r = await send(env, { to_name: 'ann lee' });
  assert.match(r.info, /sent from their gmail to ann@lab\.example/);
  assert.deepEqual(sent, [['web-me', 'ann@lab.example']]);
  assert.deepEqual(asked[0].slice(0, 2), ['ann', 'me-bot'], 'asked as the sender\'s own bot');
});

test('by name with no address given: the person is asked, nothing is sent and no address is guessed', async () => {
  const { env, sent } = envOf({ bo: { name: 'Bo Wu', aff: 'Lab B', email: 'bo@lab.example', open: [] } });
  const r = await send(env, { to_name: 'Bo Wu' });
  assert.match(r.info, /theirs to give: they have been asked/);
  assert.doesNotMatch(r.info, /@/);
  assert.deepEqual(sent, []);
});

test('two people of that name who both gave an address: which one, by institution, no address shown', async () => {
  const { env, sent } = envOf({ c1: { name: 'Cy Ng', aff: 'Lab C', email: 'c1@x.example', open: ['me-bot'] }, c2: { name: 'Cy Ng', aff: 'Lab D', email: 'c2@x.example', open: ['me-bot'] } });
  const r = await send(env, { to_name: 'Cy Ng' });
  assert.match(r.info, /2 people named Cy Ng .*Lab C.*Lab D/);
  assert.doesNotMatch(r.info, /@/);
  assert.deepEqual(sent, []);
  assert.match((await send(env, { to_name: 'Nobody Here' })).info, /no address of Nobody Here they may use/);
});
