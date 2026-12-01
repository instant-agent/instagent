// Who a request to meet (knock, tell, share_contact, an answer to a request) is for, from what the model wrote: an id from
// STATE, an @handle, or a name only one person has (a speaker named before anything showed them, 11-03:
// "我想认识 Grace Li" from someone without an agent).
// A bot built for someone and not yet confirmed by them (admin.agent.put ?listed=0: unlisted:<handle>) is in no directory
// and no search, but its own page is theirs to share: on <handle>.neu.rip a visitor asks to meet them (11-28, the user on
// shaoxuan.neu.rip: "I couldn't find anyone called 少轩 Shaoxuan here, so nothing went to them"). Such a bot is taken by its
// exact @handle only, in its own event; a name never finds it, so it stays out of search until they confirm. The request
// then goes as any other (connKnockSend): to their chat when one is bound, else held for them (connWait).
//
// High confidence only (11-30, the user: "handle或名字一定要高置信"): qsx wrote "给 @peng 回复", @peng was not found, and the
// reply went to @pengyi-fs, another "Yi Peng". So:
// - an @handle is that account and nothing else: never read as a name, never a lookalike; a bare word is that account
//   only when it is someone in touch, or no one else has it as a name;
// - a name matches only a whole name or a whole word of one (its Chinese or Latin part, the part before a bracket),
//   never a prefix;
// - the people this thread is already in touch with (known) are looked at first;
// - two or more people with that name: { ambiguous: [...] }, for the caller to ask which one, never a pick.
const nz = (x) => String(x || "").toLowerCase().replace(/[\s·.\-_]/g, "");
const HANDLE = /^[a-z0-9][a-z0-9-]{1,39}$/;
// a name's whole forms: as written, before a bracket, its Chinese part, its Latin part, and each whole word of it
// ("衣鹏 Yi Peng" → 衣鹏yipeng, 衣鹏, yipeng, yi, peng); never a prefix of a word
export function nameForms(name) {
  const s = String(name || "");
  const out = new Set([nz(s), nz(s.split(/[（(]/)[0]), nz(s.replace(/[^\u3400-\u9fff]/g, "")), nz(s.replace(/[\u3400-\u9fff]/g, "")),
    ...s.split(/[\s·,，（）()]+/).map(nz)]);
  out.delete("");
  return out;
}

// raw: what the model passed; ids: STATE's ids; dir: the directory rows; resolveHandle: a renamed handle to its current one;
// unlisted(h): the unlisted:<h> record or null; node: the event this chat is in ("" for any); known: [{pk, name}] the
// people this thread is in touch with (conn:pending). { pk, name } | { ambiguous: [{pk, name}] } | null
export async function knockTarget(raw, { ids = {}, dir = [], resolveHandle = (h) => h, unlisted = async () => null, node = "", known = [] } = {}) {
  const r = String(raw || "").trim();
  if (!r) return null;
  if (ids[r]) return { pk: ids[r] };
  const explicit = r.startsWith("@");
  const h = resolveHandle(r.replace(/^@/, "").toLowerCase());
  const kn = known.find((k) => k && k.pk === h), row = kn ? null : dir.find((e) => e.handle === h);
  const self = kn ? { pk: h, name: kn.name || h } : row ? { pk: h, name: row.name || h, aff: row.affiliation || "" } : null;
  // an @handle is only ever that account: in touch, listed, or prepared for them in this event (below); never a name
  if (explicit || kn) { if (self) return { pk: self.pk, name: self.name }; }
  else {
    // words: a whole name or a whole word of one; the people in touch first; a word that is a handle and also someone
    // else's name is asked about too
    const n = nz(r), hit = (x) => n.length >= 2 && nameForms(x.name).has(n);
    const k = known.filter((x) => x?.pk && !String(x.pk).startsWith("c:") && hit(x));
    if (k.length === 1 && (!self || self.pk === k[0].pk)) return { pk: k[0].pk, name: k[0].name || k[0].pk };
    const by = k.length ? k.map((x) => ({ pk: x.pk, name: x.name || x.pk })) : dir.filter(hit).map((x) => ({ pk: x.handle, name: x.name || x.handle, aff: x.affiliation || "" }));
    const all = self && !by.some((x) => x.pk === self.pk) ? [self, ...by] : by;
    if (all.length === 1) return { pk: all[0].pk, name: all[0].name };
    if (all.length > 1) return { ambiguous: all.slice(0, 6) };
  }
  if (!HANDLE.test(h)) return null;
  const u = await unlisted(h);
  if (!u?.entry || (node && u.node && u.node !== node)) return null;
  return { pk: h, name: u.entry.name || h };
}
