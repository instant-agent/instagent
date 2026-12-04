// Who decides whether each thing a person's agent holds is given to someone (the agent, or the person):
//   "agent" (the default): their agent weighs each request (who asks, what for, the owner's own notes) and may hold it
//   "ask": given to someone only after the owner says yes to that person
// The setting is kept by the item's own address (its url, else the note it came from, else its Join key, else its label), so
// a rebuild that numbers the sources again keeps it. Everything here is pure; PersonAgent keeps the tables.

export const SHARE_MODES = ["agent", "ask"];

// an item's own address, stable across rebuilds
export function shareKeyOf(src) {
  if (!src) return "";
  if (src.url) return String(src.url).slice(0, 400);
  if (src.from) return `from:${String(src.from).slice(0, 200)}`;
  if (src.source_key) return `key:${String(src.source_key).slice(0, 200)}`;
  return src.label ? `label:${String(src.label).slice(0, 200)}` : "";
}

// an item nobody chose for yet: what whoever invited them wrote (a note with no address of its own) waits for their
// yes; everything else is their agent's to weigh
export function defaultMode(src) {
  return src && !src.url && src.from ? "ask" : "agent";
}
// A source awaiting verification by its owner stays private, as do removed sources. Other "ask" sources can be shared per reader.
export function heldFor(index, modes, oks, asker) {
  const held = new Set();
  for (const s of index || []) {
    if (s.removed || s.check) { held.add(String(s.id)); continue; }
    const k = shareKeyOf(s);
    if ((modes.get(k) || defaultMode(s)) !== "ask") continue;
    if (asker && (oks.get(k) || new Set()).has(asker)) continue;
    held.add(String(s.id));
  }
  return held;
}

// Contacts found in someone's own material: each
// email, phone or messenger id is an item of its own, keyed contact:<kind>:<value>, with its own setting like any item.
// Its default is "ask": given to someone only
// after its owner says yes to that person, unless they set it to "agent" themselves. Contact formats only.
const C_EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// a phone: a "+" number, digits in groups split by spaces, dashes or brackets, or a mainland mobile; 9 to 15 digits. Dates,
// years, arXiv ids (2403.12345) and DOIs are not phones
const C_PHONE = /(?<![\w./-])(?:\+\d[\d ()-]{7,}\d|\(?\d{2,4}\)?(?:[ -]\d{2,5}){2,}|1[3-9]\d{9})(?![\w/-]|\.\d)/g;
// a messenger id written after its name (WeChat in Chinese, 微信: abc_123, WeChat ID: abc, Telegram: @abc)
const C_LABELLED = /((?:微信|WeChat|wechat|WhatsApp|whatsapp|Telegram|telegram|Signal|signal)\s*(?:号|ID|id)?\s*[:：]\s*)(@?[\w+-]{3,40})/g;
const nDigits = (s) => s.replace(/\D/g, "").length;
export function contactKey(kind, value) {
  const v = kind === "phone" ? String(value).replace(/[^\d+]/g, "") : String(value).trim().replace(/^@/, "").toLowerCase();
  return `contact:${kind}:${v}`.slice(0, 200);
}
const messenger = (label) => (String(label).match(/微信|wechat|whatsapp|telegram|signal/i)?.[0] || "id").toLowerCase().replace("微信", "wechat");
// every contact in a text, each with what it is and its key; map(match, item) may replace it
function eachContact(text, map) {
  const out = [];
  let t = String(text || "").replace(C_LABELLED, (m, lab, v) => { const it = { kind: messenger(lab), value: v }; it.key = contactKey(it.kind, v); out.push(it); return map ? lab + map(v, it) : m; });
  t = t.replace(C_EMAIL, (m) => { const it = { kind: "email", value: m, key: contactKey("email", m) }; out.push(it); return map ? map(m, it) : m; });
  t = t.replace(C_PHONE, (m) => { if (nDigits(m) < 9 || nDigits(m) > 15) return m; const it = { kind: "phone", value: m.trim(), key: contactKey("phone", m) }; out.push(it); return map ? map(m, it) : m; });
  return { text: t, found: out };
}
// the contacts a text holds, one per key
export function findContacts(text) {
  const seen = new Set();
  return eachContact(text).found.filter((x) => !seen.has(x.key) && seen.add(x.key));
}
// a text with every contact taken out, whatever its setting: what a visitor on the person's own page reads (scene "visit",
// context/scene-page.js), so no contact leaks into an isolated visit
export function noContacts(text) {
  return text ? eachContact(text, () => "(withheld)").text : text;
}
// a text with the contacts whose key is held for this reader taken out; every other contact stays as written
export function withheldContacts(text, keys) {
  if (!keys?.size || !text) return text;
  return eachContact(text, (m, it) => keys.has(it.key) ? "(withheld)" : m).text;
}
// a contact's mode before its owner chose one: "ask" for every one, found in their material or given from outside it; a setting they made stays as they made it
export function contactDefault() {
  return "ask";
}
// the contact keys held for this asker: set to (or by default) "ask" and not said yes to for them
export function heldContactKeys(items, modes, oks, asker) {
  const held = new Set();
  for (const c of items || []) if ((modes.get(c.key) || contactDefault(c)) === "ask" && !(asker && (oks.get(c.key) || new Set()).has(asker))) held.add(c.key);
  return held;
}
// contacts their agent was given from outside their material (an invitation's candidates): each {kind, value, origin,
// status, primary} checked and keyed like any contact; an unknown kind or a value that is not one is dropped
export const SEED_KINDS = ["email", "phone", "wechat", "whatsapp"];
export const SEED_ORIGINS = ["invite", "crawl", "portal", "cv", "self"];   // self: typed by the person on their settings
export function seedRows(items) {
  const out = new Map();
  for (const x of Array.isArray(items) ? items.slice(0, 40) : []) {
    const kind = String(x?.kind || ""), value = String(x?.value || "").trim().slice(0, 200);
    if (!SEED_KINDS.includes(kind) || !value) continue;
    if (kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) continue;
    if (kind === "phone" && value.replace(/\D/g, "").length < 7) continue;
    const key = contactKey(kind, value);
    out.set(key, { key, kind, value: kind === "email" ? value.toLowerCase() : value, origin: SEED_ORIGINS.includes(x.origin) ? x.origin : "crawl",
      status: x.status === "confirmed" ? "confirmed" : x.status === "rejected" ? "rejected" : "candidate", primary: x.primary ? 1 : 0 });
  }
  return [...out.values()];
}

// the judge's question: which of these items to hold back from this asker, for this request; and which items set to
// "ask" this request needs (so the owner is asked)
export function judgeMessages({ owner, notes, asker, question, recent, items, asked, approved = [] }) {
  const line = (x) => `${x.id} [${x.kind || "item"}] ${x.title || ""}${x.takeaway ? ` — ${String(x.takeaway).slice(0, 160)}` : ""}`;
  return [
    { role: "system", content: `You are ${owner}'s own agent. Someone is asking you something, and ${owner} left it to you to decide, item by item, what of their material you give this person. Judge only this request.
Use an item when giving it fits: it is what the question is about or helps answer it, and nothing in ${owner}'s own notes or in the item says it is not for someone like this asker or for this purpose. Hold an item when giving it to this asker for this question would go against ${owner}'s notes, or it is personal (family, health, money, private messages, contact details, a private address) and this asker has no reason to have it. Public work (papers, repos, talks, posts, a profile page) is normally fine to use. When unsure about an item this question does not need, use it: holding is for real reasons, not caution.
Separately, of the items that need ${owner}'s OK (NEED OK): such an item is normally just not used, and the answer comes from the items you decide. List one only when the question explicitly asks for something that clearly comes from that item (a fact, detail or document only it states) and nothing among the available or already approved items answers it. A broad question (who they are, an introduction, what they work on, their background in general) never needs one. None when in doubt.
Return JSON with hold and need_ok arrays of exact IDs copied from their respective lists, and a short why string. Use empty arrays when nothing matches.` },
    { role: "user", content: `${owner}'s own notes: ${notes || "(none)"}
Asker: ${asker || "(unknown)"}
${recent ? `Conversation so far:\n${recent}\n` : ""}Question: ${question}

ITEMS (you decide):
${items.map(line).join("\n") || "(none)"}

${approved.length ? "ALREADY APPROVED (available to this asker):\n" + approved.map(line).join("\n") + "\n\n" : ""}NEED OK (only with ${owner}'s yes):
${asked.map(line).join("\n") || "(none)"}` }
  ];
}
