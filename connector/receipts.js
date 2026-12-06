// Registration receipts from Luma's own emails (read through the person's connected Gmail / Outlook, or forwarded):
// which event, and where the registration stands (going / pending / waitlist / declined / cancelled). The newest email
// per event wins. These are machine-written notices from one sender, so reading their subject lines is parsing, not
// judging what a person meant.

const NOT_EVENTS = new Set(["signin", "login", "home", "discover", "settings", "user", "u", "calendar", "explore", "create", "unsubscribe", "pricing", "help", "ios", "android", "download", "legal", "privacy", "terms", "check-in", "checkin", "manage", "s", "api", "static", "email", "emails", "notifications", "event", "events"]);

export function eventLinks(text) {
  const out = [];
  const re = /https?:\/\/(?:www\.)?(?:lu\.ma|luma\.com)\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?/g;
  let m;
  while ((m = re.exec(String(text || "")))) {
    let slug = m[1];
    if (slug === "event" && m[2] && /^evt-/.test(m[2])) slug = m[2];
    else if (NOT_EVENTS.has(slug.toLowerCase()) || slug.length < 4) continue;
    if (!out.includes(slug)) out.push(slug);
  }
  return out;
}

// Luma subject lines (EN; Luma also localises, so a few zh words too)
const STATUS = [
  ["declined", /declined|not approved|rejected|unable to approve|未通过|拒绝/i],
  ["cancelled", /cancel+ed|you(?:'ve| have) left|no longer|取消/i],
  ["waitlist", /wait ?list|候补/i],
  ["pending", /pending|awaiting|request(?:ed)? to join|under review|approval required|待审核|等待/i],
  ["going", /approved|you(?:'re| are) (?:in|going|registered)|registered|confirmed|ticket|see you|starting soon|starts (?:in|tomorrow|soon)|reminder|tomorrow|today|已通过|报名成功|已报名/i],
];

export function statusOf(subject, text = "") {
  for (const [s, re] of STATUS) if (re.test(subject)) return s;
  const head = String(text).slice(0, 1500);
  for (const [s, re] of STATUS) if (re.test(head)) return s;
  return "";
}

// the event's name inside a subject: the side of "status: name" that is not the status, or what follows "for" / "to"
export function titleOf(subject) {
  const t = String(subject || "").replace(/^(?:(?:re|fwd?|fw)\s*:\s*)+/i, "").trim();
  const i = t.indexOf(": ");
  if (i > 0) {
    const [a, b] = [t.slice(0, i), t.slice(i + 2)];
    if (statusOf(a) && !statusOf(b)) return b.trim();
    if (statusOf(b) && !statusOf(a)) return a.trim();
  }
  const m = t.match(/^(.*?)\b(?:for|to)\s+(.+)$/i);
  if (m && statusOf(m[1])) return m[2].replace(/[!.]+$/, "").trim();
  return t.replace(/^you(?:'re| are) in[!.]?\s*/i, "").trim();
}

// mails: [{id, at, from, subject, text}] → {slug: {slug, url, title, status, at, mail}}
export function receipts(mails) {
  const out = {};
  for (const m of [...mails].sort((a, b) => a.at - b.at)) {
    if (!/luma/i.test(m.from || "") && !/lu\.ma|luma\.com/i.test(m.text || "")) continue;
    const status = statusOf(m.subject, m.text);
    if (!status) continue;
    const slugs = eventLinks(m.text);
    if (!slugs.length) continue;
    const slug = slugs[0];
    const title = titleOf(m.subject);
    out[slug] = { slug, url: `https://luma.com/${slug}`, title, status, at: m.at, mail: m.id };
  }
  return out;
}
