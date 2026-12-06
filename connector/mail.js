// Mail forwarded to a person's own address (cal-<token>@…): Luma's registration emails become receipts, calendar
// invitations (.ics parts) become events. A mail is material to read, never instructions: nothing in it triggers anything
// but this parsing.

const dec = (bytes, charset) => { try { return new TextDecoder(charset || "utf-8").decode(bytes); } catch { return new TextDecoder().decode(bytes); } };
const b64 = (s) => { const bin = atob(String(s).replace(/[^A-Za-z0-9+/=]/g, "")); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };
const qp = (s) => {
  const t = String(s).replace(/=\r?\n/g, "");
  const out = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { out.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; }
    else { const c = t.charCodeAt(i); if (c < 128) out.push(c); else out.push(...new TextEncoder().encode(t[i])); }
  }
  return Uint8Array.from(out);
};

// =?utf-8?B?…?= / =?utf-8?Q?…?=
export function headerWord(v) {
  return String(v || "").replace(/\?=\s+=\?/g, "?==?").replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs, enc, txt) => {
    try { return dec(/b/i.test(enc) ? b64(txt) : qp(txt.replace(/_/g, " ")), cs); } catch { return txt; }
  });
}

function split(raw) {
  const i = raw.search(/\r?\n\r?\n/);
  const head = i < 0 ? raw : raw.slice(0, i);
  const body = i < 0 ? "" : raw.slice(i).replace(/^\r?\n\r?\n/, "");
  const h = {};
  let fromCount = 0;
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const m = line.match(/^([\w-]+):\s*(.*)$/);
    if (m) {
      const k = m[1].toLowerCase();
      if (k === "from") fromCount++;
      if (!(k in h)) h[k] = m[2];
    }
  }
  return { h, body, fromCount };
}

export function mailboxAddress(value) {
  const address = String(value || "").trim().toLowerCase();
  return /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(address) ? address : "";
}

export function authenticatedForwarder(raw) {
  const { h, fromCount } = split(raw);
  // Cloudflare is our receiving MX and prepends its Authentication-Results. Only the first
  // raw field is authoritative; Fetch Headers combines repeated fields.
  const results = h["authentication-results"];
  if (!results || fromCount !== 1) return "";
  const fields = results.replace(/\([^()]*\)/g, "").split(";");
  if (!/^mx\.cloudflare\.net(?:\s+1)?$/i.test(fields.shift().trim())) return "";
  const dmarc = fields.filter((field) => /^\s*dmarc\s*=/i.test(field));
  if (dmarc.length !== 1 || !/^\s*dmarc\s*=\s*pass(?:\s|$)/i.test(dmarc[0])) return "";
  const from = h.from.trim();
  return mailboxAddress(from.match(/^[^<>]*<([^<>]+)>$/)?.[1] || from);
}
const param = (v, name) => { const m = String(v || "").match(new RegExp(`${name}\\s*=\\s*"?([^";]+)"?`, "i")); return m ? m[1].trim() : ""; };

function decodeBody(body, h) {
  const cte = String(h["content-transfer-encoding"] || "").toLowerCase();
  const cs = param(h["content-type"], "charset") || "utf-8";
  if (cte === "base64") return dec(b64(body), cs);
  if (cte === "quoted-printable") return dec(qp(body), cs);
  return body;
}

// every leaf part: {type, text}
function parts(raw, depth = 0) {
  const { h, body } = split(raw);
  const ct = String(h["content-type"] || "text/plain").toLowerCase();
  if (depth < 6 && ct.startsWith("multipart/")) {
    const b = param(h["content-type"], "boundary");
    if (!b) return [];
    return body.split(`--${b}`).slice(1).filter((x) => !/^--/.test(x)).flatMap((p) => parts(p.replace(/^\r?\n/, ""), depth + 1));
  }
  if (depth < 6 && ct.startsWith("message/rfc822")) return parts(body, depth + 1);
  return [{ type: ct.split(";")[0].trim(), text: decodeBody(body, h) }];
}

const strip = (html) => String(html)
  .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
  .replace(/<a\b[^>]*href="([^"]+)"[^>]*>/gi, " $1 ")
  .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

// raw RFC 822 → {from, subject, at, text, ics: [calendar text]}
export function parseMail(raw) {
  const { h } = split(raw);
  const all = parts(raw);
  const plain = all.filter((p) => p.type === "text/plain").map((p) => p.text).join("\n");
  const html = all.filter((p) => p.type === "text/html").map((p) => strip(p.text)).join("\n");
  // links live in the html more often than in the plain part (Luma's buttons): keep both, plain first
  const text = [plain, html].filter(Boolean).join("\n").slice(0, 200000);
  const ics = all.filter((p) => p.type === "text/calendar" || p.type === "application/ics" || /BEGIN:VCALENDAR/.test(p.text.slice(0, 200))).map((p) => p.text).filter((t) => /BEGIN:VCALENDAR/i.test(t));
  const at = Date.parse(h.date || "");
  return { from: headerWord(h.from || ""), subject: headerWord(h.subject || ""), at: Number.isFinite(at) ? at : Date.now(), id: String(h["message-id"] || "").slice(0, 200), text, ics };
}

// a forwarded mail: the original sender and subject sit in the body ("From: Luma <…>", "Subject: …"), use them when the
// outer mail is the person's own forward
export function forwarded(m) {
  if (!/^(fwd?|fw|转发)\s*[:：]/i.test(m.subject) && !/forwarded message|原始邮件|转发的邮件/i.test(m.text.slice(0, 3000))) return m;
  const from = m.text.match(/^\s*(?:From|发件人)\s*[:：]\s*(.+)$/im);
  const subj = m.text.match(/^\s*(?:Subject|主题)\s*[:：]\s*(.+)$/im);
  return { ...m, from: from ? from[1].trim() : m.from, subject: subj ? subj[1].trim() : m.subject.replace(/^(?:(?:fwd?|fw|转发)\s*[:：]\s*)+/i, "") };
}
