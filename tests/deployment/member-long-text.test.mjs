import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-24, the user: a signed-in member may send long text on the web (20,000 characters), a visitor stays at 500.
// Before, every message over 500 characters got HTTP 413, so a pasted CV or notes never reached the relay (38 paste
// turns of each long test run were refused and counted as empty replies).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const a = src.indexOf('const LONG_BYTES = 96e3, LONG_CHARS = 2e4'), part = src.slice(a, a + 3400);

test('the web chat takes a long message from someone with a bot of their own, and from nobody else', () => {
  assert.ok(a > 0);
  assert.ok(part.includes('maxBytes = principal ? LONG_BYTES : 4096'), 'without a session the request stays at 4,096 bytes');
  assert.ok(part.includes('if (size > 4096 || text.length > 500) {'), 'who they are is looked up only over the short limit');
  assert.ok(part.includes('const isMember = () => memberP ||= !bridge && principal?.contact ? ownerOf(env, principal.contact).then((h) => !!h).catch(() => false) : Promise.resolve(false);'), 'a member is someone who owns a bot; the bridge and the demo never are');
  assert.ok(part.includes('const tooMuch = async (error) => out({ error, max: await isMember() ? LONG_CHARS : 500 }, 413);'), 'every refusal carries the number of characters this person may send');
  assert.ok(part.includes('if (!await isMember()) return tooMuch(') && part.includes('if (text.length > LONG_CHARS) return tooMuch("too_long");'));
  assert.equal((part.match(/tooMuch\("too_large"\)/g) || []).length, 2, 'the two byte-size refusals too');
  assert.ok(part.indexOf('if (size > 4096 || text.length > 500)') < part.indexOf('bindingCommand(text)'), 'checked before anything acts on the text');
});

// 11-25, testing: the first paste right after claiming a link was refused as a visitor's (413, max 500); every later
// one passed. The claim binds the chat in KV, which went on answering the earlier miss; the chat's own object is asked.
test('a chat bound a moment ago is a member at once: its own object says so while KV catches up', () => {
  const wide = src.slice(a - 900, a + 2600);
  // in one place, for everything that asks whose a web chat is (the length limit, a request to meet, /conn)
  // only a signed session can have claimed; the chat's own turns read the note from memory, never calling themselves
  const jb = src.slice(src.indexOf('const JUST = new Map();'), src.indexOf('async function ownerOf('));
  assert.ok(jb.includes('if (!/^web-s[0-9a-f]{12}$/.test(c)) return null;') && jb.includes('if (m && Date.now() - m.at < 6e5) return m.handle;') && jb.includes('doStub(env.CONTACT, c + "|enam").boundJust().catch(() => null)'));
  assert.ok(src.includes('JUST.set(String(contact).toLowerCase(), { handle: w.sp, at: Date.now() });'));
  assert.ok(src.includes('return await env.RL.get(`owner:${contact.toLowerCase()}`) || await justBound(env, contact);'));
  assert.ok(!wide.includes('boundJust'), 'no copy at the call site');
  // made someone new: the note goes with the rest
  assert.ok(src.includes('await this.ctx.storage.delete("bound:just"); JUST.clear();'));
  assert.ok(src.includes('if (!cur) { await this.ctx.storage.put("bound:just", { handle: w.sp, at: Date.now() });'));
  // ten minutes, then KV alone decides
  assert.ok(src.includes('async boundJust() { const b = await this.ctx.storage.get("bound:just"); if (!b) return null; if (Date.now() - b.at > 6e5) { await this.ctx.storage.delete("bound:just"); return null; } return b.handle; }'));
});
