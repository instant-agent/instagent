// A one-time link from a person's own chat into their own page, signed in (a bare <h>.<site>/context would open as a
// visitor). KV ownlink:<code> {h, contact} for 15 minutes, spent by the site's
// /o/<t|p><code> through the relay's /identity/ownlink.
// Only in a one-to-one chat that is the owner's own bound contact (anyone who sees the link within 15 minutes
// becomes the owner in their browser): the channel proved the chat private (im.bindingContext, set only for
// Feishu p2p, DingTalk p2p, Loop's private lines, WeCom and WeChat customer service) and ownerc:<h> is this contact. Never on the web
// chat (no IM message: that session is the owner already, or is not), never in a group or anyone else's chat.
// { link } | { elsewhere: true } (an IM chat that is not theirs alone) | {} (web, or no page to link to)
export async function ownerLinkFor(env, { me, contact, own, im }) {
  if (!own || !me || !im) return {};
  const mine = !!im.bindingContext && await env.RL.get(`ownerc:${me}`).catch(() => null) === contact;
  if (!mine) return { elsewhere: true };
  const code = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.RL.put(`ownlink:${code}`, JSON.stringify({ h: me, contact, at: Date.now() }), { expirationTtl: 900 });
  return { link: `${new URL(own).origin}/o/${"p"}${code}` };
}
