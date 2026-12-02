// The MCP connector's limits and its context tool (11-26, the user). A message to and.bot is at most MESSAGE_MAX
// characters, said up front and never cut: a longer one is refused whole with its length. A person's own material
// (documents, CVs, notes, links, files) goes through and_bot_add_context into the draft their bot was built from on
// andbot-join (JOIN, /join/api/mcp/*), as material added after the build, held there until they confirm on their review
// page: the same draft, reader and confirmation as the join page. Only a connector made from their own page (the key
// record's handle, vouchBind) may add. Files cannot travel inside a tool call (the model writes its arguments): the tool
// gives a one-time upload URL, scoped to that key and person, that an agent with a shell sends files to with curl.
import { RPC_BODY_MAX } from "./rpc-limits.js";
import { createLogger } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/mcp-context.js");

export const MESSAGE_MAX = 4000;
export const CODE_MAX = 40;
// pasted text in one call; the whole JSON-RPC body stays under RPC_BODY_MAX (64 KB), so text whose characters take
// several bytes each (Chinese, Japanese, Korean) fits about a third of it
export const CONTEXT_TEXT_MAX = 50000;
// andbot-join's limits (worker.js: MAX_LINKS, MAX_FILES, the per-file and per-draft bytes, MAX_SOURCE_BYTES, MAX_BUILD_BYTES)
export const LINKS_MAX = 40, FILES_MAX = 300, FILE_MB = 25, DRAFT_MB = 300, SOURCE_MB = 1.8, HELD_MB = 16;
export const FILE_BYTES = FILE_MB * 1024 * 1024;
// files one upload URL takes, and how long it lives
export const UPLOAD_FILES_MAX = 20, UPLOAD_TTL_S = 15 * 60;

const n = (x) => x.toLocaleString("en-US");
const chars = (s) => [...s].length;
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

export const MESSAGE_TOOL = {
  name: "and_bot_message", title: "Message and.bot",
  description: `Send a message to and.bot, a network of people's own bots (researchers, engineers and others at events such as NeurIPS 2026 and AI Engineer 2026), exactly as the user would text it: look for people ("who works on coding agents?"), talk to someone's bot by name or @handle, follow someone ("follow @handle"), or join an event by sending its code. Returns and.bot's reply, which is the people's own bots speaking; show it to the user as it is, and pass the user's own words as the message. A message is at most ${n(MESSAGE_MAX)} characters; a longer one is not sent. The user's own documents, CVs, notes, links and files go through and_bot_add_context instead.`,
  inputSchema: { type: "object", properties: { message: { type: "string", maxLength: MESSAGE_MAX, description: `The user's message, in their words (at most ${n(MESSAGE_MAX)} characters).` } }, required: ["message"] },
  annotations: { readOnlyHint: false, openWorldHint: true },
};
export const JOIN_TOOL = {
  name: "and_bot_join_event", title: "Join an event on and.bot",
  description: "Join an event's node on and.bot with the code shown at the event (on a badge, a poster or a slide), so its people's bots can be found and asked.",
  inputSchema: { type: "object", properties: { code: { type: "string", maxLength: CODE_MAX, description: "The event code, e.g. AIE26." } }, required: ["code"] },
};
export const CONTEXT_TOOL = {
  name: "and_bot_add_context", title: "Add my context to and.bot",
  description: `Add the user's own material to their profile on and.bot: pasted text, links to their pages, or files (CV, papers, notes, documents). Only a connector the user took from their own page on the network can add. Nothing added here is shown to anyone until the user confirms it on their page; the reply says what was received and gives that page's link. Limits: text up to ${n(CONTEXT_TEXT_MAX)} characters per call, and the whole call under 64 KB (about 20,000 characters of Chinese, Japanese or Korean); ${LINKS_MAX} links in all; files up to ${FILE_MB} MB each, ${FILES_MAX} files and ${DRAFT_MB} MB in all; up to ${SOURCE_MB} MB of text read from any one item, and ${HELD_MB} MB of text waiting for confirmation. Nothing over a limit is cut or kept: the reply says which limit. Files cannot travel inside this call: set files to how many you will send and the reply gives a one-time upload URL, valid ${UPLOAD_TTL_S / 60} minutes, to send each file to with: curl -F file=@<path> <url>. Without a shell, send the text or links instead.`,
  inputSchema: {
    type: "object",
    properties: {
      text: { type: "string", maxLength: CONTEXT_TEXT_MAX, description: `The user's own text: notes, a CV or a document pasted whole (at most ${n(CONTEXT_TEXT_MAX)} characters).` },
      label: { type: "string", maxLength: 80, description: "A short name for the text, e.g. \"CV\"." },
      links: { type: "array", maxItems: LINKS_MAX, items: { type: "string", maxLength: 500 }, description: `Links to the user's own pages, papers, repositories or profiles (at most ${LINKS_MAX} in all).` },
      files: { type: "integer", minimum: 1, maximum: UPLOAD_FILES_MAX, description: `How many files you will upload (1-${UPLOAD_FILES_MAX}); the reply gives the upload URL.` },
    },
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
};

const fail = (text) => ({ content: [{ type: "text", text }], isError: true });
const said = (text) => ({ content: [{ type: "text", text }] });

// and_bot_message / and_bot_join_event: the text to send, or a tool error saying the limit (nothing is sent or cut)
export function sendable(name, a = {}) {
  const join = name === "and_bot_join_event";
  const text = String((join ? a.code : a.message) ?? "").trim(), len = chars(text);
  if (join && len > CODE_MAX) return { error: fail(`An event code is at most ${CODE_MAX} characters; this one is ${n(len)}. Nothing was sent.`) };
  if (!join && len > MESSAGE_MAX) return { error: fail(`This message is ${n(len)} characters; and.bot takes at most ${n(MESSAGE_MAX)} characters per message, so nothing was sent. Send a shorter message. Longer material (documents, CVs, notes, files) goes through and_bot_add_context.`) };
  return { text };
}

// the JSON-RPC answer to a body over RPC_BODY_MAX on /mcp/<key>: the limit, and where longer material goes
export const mcpTooLarge = () => ({ jsonrpc: "2.0", id: null, error: { code: -32600, message: `Request body too large: one call is at most ${RPC_BODY_MAX / 1024} KB. Send long text in parts through and_bot_add_context, or as a file through its upload URL.` } });

export async function joinCall(env, path, init) {
  const r = await env.JOIN.fetch(new Request(`https://join${path}`, { ...init, headers: { ...init.headers || {}, "x-claim-key": env.JOIN_CLAIM_KEY } }));
  const body = await r.json().catch(() => ({ error: "unavailable" }));
  return { status: r.status, body };
}

// andbot-join's refusals, in words
function refusal(b) {
  const e = b?.error || "unavailable";
  if (e === "too_long") return `The text is ${n(b.length)} characters; one call takes at most ${n(b.limit)}. Nothing was kept. Send it in parts, or as a file.`;
  if (e === "too_many_links") return `Links are at most ${b.limit} in all${b.have !== undefined ? `; ${b.have} are there already` : ""}. Nothing was kept.`;
  if (e === "too_many_files") return `Files are at most ${b.limit} in all; ${b.have} are there already. Nothing was kept.`;
  if (e === "draft_full") return `Files are at most ${DRAFT_MB} MB in all; ${mb(b.have)} are there already. Nothing was kept.`;
  if (e === "file_too_large") return `Each file is at most ${FILE_MB} MB; ${b.name ? `"${b.name}" is` : "this upload is"} ${mb(b.size)}. Nothing was kept.`;
  if (e === "too_large") return `Text waiting for the owner's confirmation is at most ${HELD_MB} MB; ${mb(b.have)} is waiting already. Nothing was kept; once they confirm on their page, more can be added.`;
  if (e === "bad_link") return `A link is at most ${b.limit || 500} characters. Nothing was kept.`;
  if (e === "no_draft" || e === "not_live" || e === "draft_taken" || e === "deleted" || e === "not_found" || e === "forbidden") return "There is no profile on the network for this connector to add to yet. Nothing was kept.";
  return "Adding context did not work just now; nothing was kept. Try again later.";
}

// The reader's notes (why a page was not read, how it relates to them) come from andbot-join in the language asked for
// (?lang=, 11-27: andbot-join keeps every note in Chinese and English): English, unless the call's own words (its text and
// label) are Chinese, judged by script alone, never by what the words say. Four Latin letters weigh about one Han
// character, as andbot-join's note-lang.js langOfText does
export function callLang(a = {}) {
  const s = `${typeof a.label === "string" ? a.label : ""} ${typeof a.text === "string" ? a.text.slice(0, 4000) : ""}`;
  const han = (s.match(/\p{Script=Han}/gu) || []).length, latin = (s.match(/\p{Script=Latin}/gu) || []).length;
  return han >= 2 && han * 4 >= latin ? "zh" : "en";
}
// A fallback for an English reply: a note that still comes back in another script (an item read before 11-27 has only a
// Chinese note; a page's description the model wrote in a Chinese draft's language) is put into English by the model
// first. Without the model, or if it fails, the note is left to their page.
const OTHER_SCRIPT = /[^\u0000-\u024f\u2000-\u206f]/;
export async function notesInEnglish(env, items) {
  const idx = items.map((x, i) => (x && typeof x.note === "string" && OTHER_SCRIPT.test(x.note) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return items;
  let out = null;
  if (env.BIO_LLM) {
    try {
      const r = await Promise.race([
        env.BIO_LLM.chat({ model: "anthropic/claude-haiku-5.5", max_tokens: 8000, messages: [
          { role: "system", content: "Put each note into plain, short English, keeping its meaning and any names, titles or links as they are. Reply with a JSON array of strings, one per note, in the same order, and nothing else." },
          { role: "user", content: JSON.stringify(idx.map((i) => items[i].note)) }] }),
        new Promise((res) => setTimeout(() => res(null), 8000)),
      ]);
      const a = r && r.ok && r.text ? JSON.parse(String(r.text).replace(/^```(?:json)?\s*|\s*```$/g, "")) : null;
      if (Array.isArray(a) && a.length === idx.length && a.every((t) => typeof t === "string" && t.trim() && !OTHER_SCRIPT.test(t))) out = a;
    } catch (e) { projectLog.error("mcp note english", 106, e); }
  }
  const copy = items.slice();
  idx.forEach((i, j) => { copy[i] = { ...items[i], note: out ? out[j].trim().slice(0, 300) : "the reason is shown on their page" }; });
  return copy;
}

function itemLine(x) {
  const what = x.kind === "file" ? "file" : x.kind === "link" ? "link" : "text";
  const name = x.label || x.url ? `${what} "${x.label || x.url}"` : what;
  if (x.error) return `- ${name}: not kept (${x.error === "bad_link" ? "not a link" : x.error})`;
  if (x.status === "held") return `- ${name}: read${x.chars ? ` (${n(x.chars)} characters)` : ""}, waiting for confirmation`;
  return `- ${name}: kept, but could not be read${x.note ? ` (${x.note})` : ""}`;
}
const whereNow = (b) => b.review ? `Nothing here is shown to anyone until the owner confirms it on their page: ${b.review}` : "Nothing here is shown to anyone until the owner confirms it on their page.";

const NOT_OWN = "Adding context needs the user's own connector: this connector was not made from their own page on the network. They take the connector address from their own page (signed in there), and then their material can be added here.";

// tools/call and_bot_add_context for key record k (key: the connector key; base: this relay's origin)
export async function addContext(env, k, key, a = {}, base = "https://relay.and.bot") {
  if (!k?.handle) return fail(NOT_OWN);
  const text = typeof a.text === "string" ? a.text.trim() : "";
  const links = (Array.isArray(a.links) ? a.links : typeof a.links === "string" ? [a.links] : []).map((x) => String(x).trim()).filter(Boolean);
  const files = a.files === undefined || a.files === null || a.files === "" ? 0 : Number(a.files);
  if (chars(text) > CONTEXT_TEXT_MAX) return fail(`The text is ${n(chars(text))} characters; one call takes at most ${n(CONTEXT_TEXT_MAX)}. Nothing was kept. Send it in parts, or as a file (set files).`);
  if (links.length > LINKS_MAX) return fail(`At most ${LINKS_MAX} links; this call sent ${links.length}. Nothing was kept.`);
  if (links.some((x) => x.length > 500)) return fail("A link is at most 500 characters. Nothing was kept.");
  if (!Number.isInteger(files) || files < 0 || files > UPLOAD_FILES_MAX) return fail(`files is how many files you will upload, 1 to ${UPLOAD_FILES_MAX}. Nothing was kept.`);
  if (!text && !links.length && !files) return fail("Nothing to add: send text, links, or files (how many).");
  if (!env.JOIN || !env.JOIN_CLAIM_KEY) return fail("Adding context is not available here yet. Nothing was kept.");
  const lang = callLang(a), q = new URLSearchParams({ handle: k.handle, ...k.node ? { node: k.node } : {}, lang });
  // text and links go now; for files alone this only finds (or opens) their draft and its review link
  const r = await joinCall(env, `/join/api/mcp/context?${q}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, label: String(a.label || "").slice(0, 80), links }) }).catch(() => ({ status: 503, body: {} }));
  if (r.status !== 200 || r.body.error) return fail(refusal(r.body));
  const got = Array.isArray(r.body.added) ? r.body.added : [], added = lang === "en" ? await notesInEnglish(env, got) : got, out = [];
  if (added.length) out.push(`Received ${added.length} item${added.length === 1 ? "" : "s"}:`, ...added.map(itemLine));
  if (files) {
    const tok = "mu_" + [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join(""), until = Date.now() + UPLOAD_TTL_S * 1e3;
    await env.RL.put(`mcpup:${tok}`, JSON.stringify({ key, handle: k.handle, node: k.node || null, n: files, until }), { expirationTtl: UPLOAD_TTL_S });
    out.push(`Upload URL for ${files} file${files === 1 ? "" : "s"}, valid until ${new Date(until).toISOString().slice(11, 16)} UTC (${UPLOAD_TTL_S / 60} minutes): ${base}/mcp-upload/${tok}`,
      `Send one file per request: curl -F file=@<path> ${base}/mcp-upload/${tok}`,
      `Each file at most ${FILE_MB} MB; each request answers with what was received.`);
  }
  out.push(whereNow(r.body));
  return said(out.join("\n"));
}

const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// POST|PUT /mcp-upload/<token>: one file (curl -F file=@path, or the raw bytes with ?name=) into the person's draft,
// held until they confirm. The token lives UPLOAD_TTL_S, takes the number of files it was made for, and works only
// while the connector it was made for is still that person's
export async function mcpUpload(req, env, tok, personOf) {
  if (req.method !== "POST" && req.method !== "PUT") return new Response("", { status: 405, headers: { allow: "POST, PUT" } });
  const t = await env.RL.get(`mcpup:${tok}`, "json").catch(() => null);
  if (!t || !(t.until > Date.now()) || !(t.n > 0)) return reply({ error: "expired", message: "This upload URL has expired or has been used for all its files. Ask and_bot_add_context for a new one (set files)." }, 410);
  const k0 = await env.RL.get(`mcpkey:${t.key}`, "json").catch(() => null), k = env.RELAY_ENV === "staging" && !k0?.t ? null : k0;
  if (!k || !k.handle || k.handle !== t.handle) return reply({ error: "forbidden", message: "This upload URL no longer belongs to a connector of the owner's." }, 403);
  if (env.INTERCONTEXT_NETWORK === "off" && (!personOf || await personOf(env, k.contact) !== k.handle)) return reply({ error: "forbidden" }, 403);
  const len = Number(req.headers.get("content-length"));
  if (!Number.isFinite(len) || len <= 0) return reply({ error: "length_required", message: "Send the file with its length: curl -F file=@<path> <url>" }, 411);
  if (len > FILE_BYTES + 1024 * 1024) return reply({ error: "file_too_large", message: `Each file is at most ${FILE_MB} MB; this upload is ${mb(len)}. Nothing was kept.` }, 413);
  if (!env.JOIN || !env.JOIN_CLAIM_KEY) return reply({ error: "unavailable", message: "Uploads are not available here yet. Nothing was kept." }, 503);
  // the file is counted before it is sent on (two at once cannot both take the last one), and given back if it is not kept
  const left = t.n - 1, ttl = Math.max(60, Math.ceil((t.until - Date.now()) / 1e3));
  if (left > 0) await env.RL.put(`mcpup:${tok}`, JSON.stringify({ ...t, n: left }), { expirationTtl: ttl }); else await env.RL.delete(`mcpup:${tok}`);
  // an upload carries no words of the agent's: its notes come in English
  const q = new URLSearchParams({ handle: t.handle, ...t.node ? { node: t.node } : {}, lang: "en", ...new URL(req.url).searchParams.get("name") ? { name: new URL(req.url).searchParams.get("name").slice(0, 120) } : {} });
  const r = await joinCall(env, `/join/api/mcp/file?${q}`, { method: "POST", headers: { "content-type": req.headers.get("content-type") || "application/octet-stream", "content-length": String(len) }, body: req.body, duplex: "half" }).catch(() => ({ status: 503, body: {} }));
  if (r.status !== 200 || r.body.error) {
    if (await env.RL.get(`mcpup:${tok}`, "json").then((x) => x?.n === left || (!x && left === 0)).catch(() => false)) await env.RL.put(`mcpup:${tok}`, JSON.stringify({ ...t, n: left + 1 }), { expirationTtl: ttl });
    return reply({ error: r.body?.error || "unavailable", message: refusal(r.body) }, r.status === 200 ? 400 : r.status);
  }
  const added = await notesInEnglish(env, Array.isArray(r.body.added) ? r.body.added : []);
  return reply({ ok: true, received: added.map((x) => itemLine(x).slice(2)), files_left: Math.max(0, left), message: whereNow(r.body), ...r.body.review ? { review: r.body.review } : {} });
}
