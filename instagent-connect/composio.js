// Google Calendar, Gmail and Outlook through Composio's managed OAuth (project "instagent"). We never hold the provider
// token: calls go through Composio's proxy, named by our pseudonymous user_id + the connected account id we stored.
// Reads, and one write: sending a mail the person asked for in their own words (11-23, the user: "帮助用户发邮件给想联系，
// 但是双方还没有关注的用户和作者", sent directly); Outlook sends only once its auth config has Mail.Send.

const API = "https://backend.composio.dev/api/v3.1";

// auth configs set up 11-16 in the instagent project (memory: composio-instagent-project)
export const TOOLKITS = {
  google: { toolkit: "googlecalendar", auth: "ac_wifXgHqgBiJU" },
  gmail: { toolkit: "gmail", auth: "ac_CrasFAxHqpoe" },
  outlook: { toolkit: "outlook", auth: "ac_WTFBQ60-bw-M" },
};

async function call(env, path, { method = "GET", body, fetcher = fetch } = {}) {
  if (!env.COMPOSIO_API_KEY) throw new Error("COMPOSIO_API_KEY not set");
  const r = await fetcher(`${API}${path}`, { method, headers: { "x-api-key": env.COMPOSIO_API_KEY, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`composio ${r.status} ${(j.error && (j.error.message || j.error)) || j.message || ""}`.slice(0, 200));
  return j;
}

// a Connect Link for one provider → {url, account}
export function authConfig(env, provider) {
  if (env.INTERCONTEXT_NETWORK === "off") return env[`COMPOSIO_${provider.toUpperCase()}_AUTH_CONFIG`] || "";
  return TOOLKITS[provider]?.auth || "";
}

export async function link(env, userId, provider, callbackUrl, fetcher) {
  const t = TOOLKITS[provider];
  if (!t) throw new Error(`unknown provider ${provider}`);
  const config = authConfig(env, provider);
  if (!config) throw new Error(`COMPOSIO_${provider.toUpperCase()}_AUTH_CONFIG not set`);
  const s = await call(env, "/tool_router/session", { method: "POST", fetcher, body: { user_id: userId, toolkits: { enable: [t.toolkit] }, auth_configs: { [t.toolkit]: config }, manage_connections: { enable: true, callback_url: callbackUrl } } });
  const l = await call(env, `/tool_router/session/${s.session_id}/link`, { method: "POST", fetcher, body: { toolkit: t.toolkit, callback_url: callbackUrl } });
  return { url: l.redirect_url, account: l.connected_account_id };
}

export async function account(env, id, fetcher) {
  const a = await call(env, `/connected_accounts/${encodeURIComponent(id)}`, { fetcher });
  return { status: a.status, userId: a.user_id || a.userId || null, toolkit: (a.toolkit && (a.toolkit.slug || a.toolkit)) || null };
}

export async function remove(env, id, fetcher) {
  await call(env, `/connected_accounts/${encodeURIComponent(id)}`, { method: "DELETE", fetcher }).catch(() => {});
}

// GET through the proxy; query: {k: v}
export async function get(env, userId, accountId, url, query = {}, fetcher, headers = {}) {
  // Composio names where a parameter goes with "type" (11-23: "in" was refused, "parameters.0.type: Required", so no Gmail,
  // Google Calendar or Outlook read had ever gone through)
  const parameters = [...Object.entries(query).map(([name, value]) => ({ name, value: String(value), type: "query" })), ...Object.entries(headers).map(([name, value]) => ({ name, value, type: "header" }))];
  const j = await call(env, "/tools/execute/proxy", { method: "POST", fetcher, body: { user_id: userId, connected_account_id: accountId, endpoint: url, method: "GET", parameters } });
  const status = j.status || j.data?.status;
  if (j.successful === false || (status && status >= 400)) {
    const e = new Error(`proxy ${status || ""} ${JSON.stringify(j.error || j.data?.error || "").slice(0, 120)}`);
    e.code = status;
    throw e;
  }
  return j.data;
}

// POST through the proxy with a JSON body (sending mail)
export async function post(env, userId, accountId, url, body, fetcher) {
  const j = await call(env, "/tools/execute/proxy", { method: "POST", fetcher, body: { user_id: userId, connected_account_id: accountId, endpoint: url, method: "POST", body } });
  const status = j.status || j.data?.status;
  if (j.successful === false || (status && status >= 400)) {
    const e = new Error(`proxy ${status || ""} ${JSON.stringify(j.error || j.data?.error || "").slice(0, 160)}`);
    e.code = status;
    throw e;
  }
  return j.data || {};
}

// ---- calendars → events [{uid,title,start,end,allDay,loc,url,busy}] ----

export async function googleEvents(env, userId, accountId, { from, to }, fetcher) {
  const out = [];
  let pageToken = "";
  for (let i = 0; i < 5; i++) {
    const q = { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" };
    if (pageToken) q.pageToken = pageToken;
    const d = await get(env, userId, accountId, "https://www.googleapis.com/calendar/v3/calendars/primary/events", q, fetcher);
    if (d.timeZone) out.tz = d.timeZone; // the calendar's own zone: where they usually are
    for (const e of d.items || []) {
      if (e.status === "cancelled") continue;
      const me = (e.attendees || []).find((a) => a.self);
      if (me && me.responseStatus === "declined") continue;
      const allDay = !!(e.start && e.start.date);
      const start = allDay ? Date.parse(`${e.start.date}T00:00:00Z`) : Date.parse(e.start?.dateTime);
      const end = allDay ? Date.parse(`${e.end.date}T00:00:00Z`) : Date.parse(e.end?.dateTime);
      if (!Number.isFinite(start)) continue;
      const desc = String(e.description || "");
      out.push({ uid: `g:${e.id}`, title: e.summary || "", start, end: end || start, allDay, loc: e.location || "", busy: e.transparency !== "transparent",
        url: (desc.match(/https?:\/\/(?:lu\.ma|luma\.com)\/[A-Za-z0-9_-]+/) || [])[0] || "" });
    }
    pageToken = d.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export async function outlookEvents(env, userId, accountId, { from, to }, fetcher) {
  const d = await get(env, userId, accountId, "https://graph.microsoft.com/v1.0/me/calendarView",
    { startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), $top: "200", $select: "id,subject,start,end,isAllDay,location,showAs,isCancelled,responseStatus,bodyPreview" },
    fetcher, { Prefer: 'outlook.timezone="UTC"' });
  const out = [];
  for (const e of d.value || []) {
    if (e.isCancelled || e.responseStatus?.response === "declined") continue;
    const start = Date.parse(`${e.start.dateTime}Z`.replace(/ZZ$/, "Z")), end = Date.parse(`${e.end.dateTime}Z`.replace(/ZZ$/, "Z"));
    if (!Number.isFinite(start)) continue;
    out.push({ uid: `o:${e.id}`, title: e.subject || "", start, end, allDay: !!e.isAllDay, loc: e.location?.displayName || "", busy: !/free|workingElsewhere/.test(e.showAs || ""),
      url: (String(e.bodyPreview || "").match(/https?:\/\/(?:lu\.ma|luma\.com)\/[A-Za-z0-9_-]+/) || [])[0] || "" });
  }
  return out;
}

// ---- mail: Luma's own emails only (receipts for registrations) ----

export async function mailboxProfile(env, userId, accountId, provider, fetcher) {
  if (provider === "gmail") {
    const profile = await get(env, userId, accountId, "https://gmail.googleapis.com/gmail/v1/users/me/profile", {}, fetcher);
    return profile.emailAddress;
  }
  const profile = await get(env, userId, accountId, "https://graph.microsoft.com/v1.0/me", { $select: "mail" }, fetcher);
  return profile.mail;
}

const b64dec = (s) => { try { return decodeURIComponent(escape(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")))); } catch { return ""; } };
function gmailText(part) {
  if (!part) return "";
  if (part.body && part.body.data && /text\/(plain|html)/.test(part.mimeType || "")) return b64dec(part.body.data);
  return (part.parts || []).map(gmailText).join("\n");
}

export async function gmailLuma(env, userId, accountId, { days = 45, max = 25 } = {}, fetcher) {
  const list = await get(env, userId, accountId, "https://gmail.googleapis.com/gmail/v1/users/me/messages", { q: `from:(luma.com OR lu.ma OR luma-mail.com) newer_than:${days}d`, maxResults: String(max) }, fetcher);
  const out = [];
  for (const m of (list.messages || []).slice(0, max)) {
    const d = await get(env, userId, accountId, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}`, { format: "full" }, fetcher).catch(() => null);
    if (!d) continue;
    const h = Object.fromEntries((d.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
    out.push({ id: `gm:${m.id}`, at: +d.internalDate || Date.parse(h.date) || 0, from: h.from || "", subject: h.subject || "", text: gmailText(d.payload).slice(0, 20000) });
  }
  return out;
}

export async function outlookLuma(env, userId, accountId, { max = 25 } = {}, fetcher) {
  const d = await get(env, userId, accountId, "https://graph.microsoft.com/v1.0/me/messages", { $search: '"from:luma"', $top: String(max), $select: "id,subject,from,receivedDateTime,body" }, fetcher);
  return (d.value || []).filter((m) => /luma/i.test(m.from?.emailAddress?.address || "")).map((m) => ({ id: `om:${m.id}`, at: Date.parse(m.receivedDateTime) || 0, from: m.from?.emailAddress?.address || "", subject: m.subject || "", text: String(m.body?.content || "").slice(0, 20000) }));
}

// ---- mail about NeurIPS (11-23): the conference's own senders and anything that names it, newest first. Only headers and
// the provider's short preview are kept for the list; a whole message is read when the agent opens it (mailBody). Which of
// them really matter (registration, visa letter, a poster slot, a workshop, someone writing to them) is the model's reading
// in the harness, not a word list here.
export const NEURIPS_GMAIL_Q = '(neurips OR "neural information processing systems" OR openreview OR from:neurips.cc OR from:openreview.net OR from:cmt3.research.microsoft.com) newer_than:180d -category:promotions';
const hdr = (d) => Object.fromEntries((d.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
// known: {id: item} already read; only new ids are fetched (one call each), at most `fresh` per run
export async function gmailNeurips(env, userId, accountId, { max = 40, fresh = 15, known = {} } = {}, fetcher) {
  const list = await get(env, userId, accountId, "https://gmail.googleapis.com/gmail/v1/users/me/messages", { q: NEURIPS_GMAIL_Q, maxResults: String(max) }, fetcher);
  const out = [];
  let n = 0;
  for (const m of list.messages || []) {
    const id = `gm:${m.id}`;
    if (known[id]) { out.push(known[id]); continue; }
    if (n >= fresh) continue;
    n++;
    const d = await get(env, userId, accountId, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}`, { format: "metadata" }, fetcher).catch(() => null);
    if (!d) continue;
    const h = hdr(d);
    out.push({ id, thread: d.threadId || "", at: +d.internalDate || Date.parse(h.date) || 0, from: h.from || "", to: h.to || "", subject: h.subject || "", preview: String(d.snippet || "").slice(0, 300), labels: (d.labelIds || []).filter((x) => /INBOX|SENT|IMPORTANT|UNREAD/.test(x)) });
  }
  return out;
}
export async function outlookNeurips(env, userId, accountId, { max = 40 } = {}, fetcher) {
  const d = await get(env, userId, accountId, "https://graph.microsoft.com/v1.0/me/messages", { $search: '"neurips OR openreview OR \\"neural information processing\\""', $top: String(max), $select: "id,conversationId,subject,from,toRecipients,receivedDateTime,bodyPreview,isRead" }, fetcher);
  return (d.value || []).map((m) => ({ id: `om:${m.id}`, thread: m.conversationId || "", at: Date.parse(m.receivedDateTime) || 0, from: m.from?.emailAddress ? `${m.from.emailAddress.name || ""} <${m.from.emailAddress.address || ""}>` : "", to: (m.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean).join(", "), subject: m.subject || "", preview: String(m.bodyPreview || "").slice(0, 300), labels: m.isRead ? [] : ["UNREAD"] }));
}
const untag = (h) => String(h || "").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
export async function gmailBody(env, userId, accountId, id, fetcher) {
  const d = await get(env, userId, accountId, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${String(id).replace(/^gm:/, "")}`, { format: "full" }, fetcher);
  const h = hdr(d);
  const t = gmailText(d.payload);
  return { from: h.from || "", to: h.to || "", subject: h.subject || "", at: +d.internalDate || 0, text: (/<[a-z][\s\S]*>/i.test(t) ? untag(t) : t).slice(0, 12000) };
}
export async function outlookBody(env, userId, accountId, id, fetcher) {
  const m = await get(env, userId, accountId, `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(String(id).replace(/^om:/, ""))}`, { $select: "subject,from,toRecipients,receivedDateTime,body" }, fetcher);
  const t = String(m.body?.content || "");
  return { from: m.from?.emailAddress?.address || "", to: (m.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean).join(", "), subject: m.subject || "", at: Date.parse(m.receivedDateTime) || 0, text: (m.body?.contentType === "html" ? untag(t) : t).slice(0, 12000) };
}

// ---- sending one mail they asked for ----
const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const word = (s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
export function rfc822({ to, subject, text, inReplyTo }) {
  const lines = [`To: ${to}`, `Subject: ${word(String(subject || "").replace(/[\r\n]+/g, " "))}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64"];
  if (inReplyTo) lines.push(`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`);
  const body = btoa(unescape(encodeURIComponent(String(text || "")))).replace(/.{76}/g, "$&\r\n");
  return `${lines.join("\r\n")}\r\n\r\n${body}`;
}
export async function gmailSend(env, userId, accountId, { to, subject, text, thread }, fetcher) {
  const d = await post(env, userId, accountId, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { raw: b64url(rfc822({ to, subject, text })), ...thread ? { threadId: thread } : {} }, fetcher);
  return { id: d.id ? `gm:${d.id}` : "", thread: d.threadId || "" };
}
export async function outlookSend(env, userId, accountId, { to, subject, text }, fetcher) {
  await post(env, userId, accountId, "https://graph.microsoft.com/v1.0/me/sendMail", { message: { subject, body: { contentType: "Text", content: text }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: true }, fetcher);
  return { id: "", thread: "" };
}

// ---- a service's own tools, all of them (11-23, the user: "最好是能调用服务自带工具里的全部，标准化一点接入。既然通过composio都能
// 连接了"): Composio's catalogue for a toolkit is searched by what is to be done, a tool is run by its slug for this
// person's connected account. kind: read (readOnlyHint), destructive (destructiveHint), else write.
const kindOf = (tags) => (tags || []).includes("readOnlyHint") ? "read" : (tags || []).includes("destructiveHint") ? "destructive" : "write";
const brief = (schema) => {
  const req = new Set(schema?.required || []);
  return Object.entries(schema?.properties || {}).map(([k, v]) => ({ name: k, type: v.type || (v.anyOf ? "any" : ""), required: req.has(k), ...v.enum ? { enum: v.enum.slice(0, 12) } : {}, ...v.default !== undefined && v.default !== null ? { default: v.default } : {}, about: String(v.description || "").slice(0, 160) }));
};
// a toolkit's whole catalogue, short: Composio's search matches literal words only (11-23: "profile total messages" found
// nothing), so the model reads the list and picks; the arguments come with toolInfo for the one it picked
export async function toolsAll(env, toolkit, fetcher) {
  const out = [];
  let cursor = "";
  for (let i = 0; i < 3; i++) {
    const q = new URLSearchParams({ toolkit_slug: toolkit, limit: "200" });
    if (cursor) q.set("cursor", cursor);
    const d = await call(env, `/tools?${q}`, { fetcher });
    for (const t of d.items || []) if (!t.is_deprecated) out.push({ tool: t.slug, kind: kindOf(t.tags), about: String(t.description || "").replace(/\s+/g, " ").slice(0, 110) });
    cursor = d.next_cursor || "";
    if (!cursor || (d.items || []).length < 200) break;
  }
  return out;
}
export async function toolInfo(env, slug, fetcher) {
  const t = await call(env, `/tools/${encodeURIComponent(slug)}`, { fetcher });
  return { tool: t.slug, toolkit: (t.toolkit && (t.toolkit.slug || t.toolkit)) || "", kind: kindOf(t.tags), about: String(t.description || "").slice(0, 400), args: brief(t.input_parameters) };
}
export async function toolRun(env, userId, accountId, slug, args, fetcher) {
  const j = await call(env, `/tools/execute/${encodeURIComponent(slug)}`, { method: "POST", fetcher, body: { user_id: userId, connected_account_id: accountId, arguments: args || {} } });
  if (j.successful === false) { const e = new Error(String(j.error || "failed").slice(0, 300)); if (/403|insufficient|scope|permission/i.test(String(j.error || ""))) e.code = 403; throw e; }
  return j.data;
}
// every toolkit with a managed auth config in the instagent project (memory: composio-instagent-project); the first three
// also feed the agenda, the rest are reached only through their own tools
Object.assign(TOOLKITS, {
  calendly: { toolkit: "calendly", auth: "ac_v7S4NdYJl219" }, calcom: { toolkit: "cal", auth: "ac_177mvGuqXc7C" }, eventbrite: { toolkit: "eventbrite", auth: "ac_4T_cxZNQ5Vod" },
  zoom: { toolkit: "zoom", auth: "ac_RhMVGIBQSW0_" }, googlemeet: { toolkit: "googlemeet", auth: "ac_p9IcmaUbdl-v" }, notion: { toolkit: "notion", auth: "ac_4MoYkJzd8vax" },
  github: { toolkit: "github", auth: "ac_tmduWKkPnmFY" }, googledrive: { toolkit: "googledrive", auth: "ac_cGIOJjn-AwP9" }, googledocs: { toolkit: "googledocs", auth: "ac_Ntvzg5JzE4Fl" },
  youtube: { toolkit: "youtube", auth: "ac_T956ehuEA_QI" }, linkedin: { toolkit: "linkedin", auth: "ac_a_UmU-jxx_y_" }, hubspot: { toolkit: "hubspot", auth: "ac_PfHnlcvj9Pnt" },
});
