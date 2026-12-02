// Which bot a chat contact owns now, as the relay's identity registry says (11-30, B1/B2 of the NeurIPS phone test). One
// contact owned the prepared @shaoxuan by the registry (claimed from its link), then confirmed an old draft of theirs
// on the review page and got @qsx as well: two bots, the chat answering as @shaoxuan, "my page" (imdraft:<contact>)
// opening @qsx, and what they said in the chat written into the @qsx draft. The relay decides who owns what (GET
// /admin/owner: ownerOf, the registry first, then the build's owner binding for a valid identity without a handle).
//
// {handle: string|null}: what the relay answered. {legacy: true, handle: null}: a relay from before this route (404
// "not found"), while the two are deployed one after the other or one is rolled back. {error: "identity_unavailable"}:
// the lookup failed, which is never "nobody": the caller leaves things as they are (nothing built, nothing written).
const OWNED = /^[a-z][a-z0-9-]{1,40}$/;
export async function contactOwner(env, contact) {
  const c = String(contact || "").trim().toLowerCase();
  if (!c) return { handle: null };
  if (!env?.RELAY) return { error: "identity_unavailable" };
  try {
    const r = await env.RELAY.fetch(new Request(`https://relay/admin/owner?contact=${encodeURIComponent(c)}`, { headers: { "x-relay-key": env.OPS_KEY || "" } }));
    const j = await r.json().catch(() => null);
    if (r.status === 404 && j?.error === "not found") return { legacy: true, handle: null };
    if (!r.ok || !j || j.error || !Object.hasOwn(j, "handle")) return { error: "identity_unavailable" };
    if (j.handle == null || j.handle === "") return { handle: null };
    const h = String(j.handle).toLowerCase();
    return OWNED.test(h) ? { handle: h } : { error: "identity_unavailable" };
  } catch { return { error: "identity_unavailable" }; }
}

// a draft is the owned bot's when it built that bot, or, not built yet, builds onto it: a speaker's or organizer's
// draft for the bot prepared for them (role.handle), which their link already made theirs
export function draftOfBot(meta, handle) {
  if (!meta || meta.deleted || !handle) return false;
  if (meta.build) return meta.build.handle === handle;
  return meta.role?.handle === handle;
}

// a build for this contact: refused when the contact owns another bot (never a second one, never the owner binding of
// the first written over), held when the registry cannot be read. A relay from before the lookup holds it too: a
// build is the one step that cannot be taken back
export async function buildOwnerCheck(env, contact, handle) {
  if (!String(contact || "").trim()) return null;
  const own = await contactOwner(env, contact);
  if (own.error || own.legacy) return { error: "identity_unavailable", message: "Who owns this chat account could not be checked. Nothing was built; try again shortly." };
  if (own.handle && own.handle !== handle) { const shown = await shownHandle(env, own.handle); return { error: "contact_has_bot", handle: shown, message: `This chat account already has a bot: @${shown}.` }; }
  return null;
}

// a bot's id as the name it goes by now (the relay's handles.js map, KV "handles"), as the person knows it
export async function shownHandle(env, id) {
  let m = null;
  try { m = await env.RL?.get("handles", "json"); } catch { /* the id is shown */ }
  const s = m && typeof m === "object" ? m.shown?.[id] : null;
  return typeof s === "string" && s ? s : id;
}
