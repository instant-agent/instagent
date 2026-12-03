import { joinCall } from "../mcp-context.js";
import { doStub } from "../worker-runtime.js";

// The owner adding to or taking from their own material on neu.rip's settings page (/context, 11-30, the user: 修复直接开).
// Before, a link typed there showed "being read" while nothing read it, a file was only named in the chat box, and a
// source taken out stayed with the bot. Now, for someone whose bot is live (the caller has checked the web session owns
// handle h): links and files go to Join as material added after the build, read now and handed to the bot at once
// (own=1: theirs, not their agent's, so nothing waits for a confirmation); a source taken out keeps its place with a
// note that they removed it (PersonAgent.sourceDrop); bringing it back reads its address again.
export const SELF_LINKS_MAX = 10;
export const SELF_FILE_BYTES = 25 * 1024 * 1024;
const LINK_MAX = 500;

// the fields of a /self body this module answers for
export const selfMaterialAsked = (b) => !!b && ("links_add" in b || "source_drop" in b || "source_back" in b || "items_status" in b);
// items_status: how many ids one ask reads (the page keeps its last 20 rows), and what a Join late-item id looks like
export const SELF_STATUS_MAX = 20;
const ITEM_ID = /^l[a-z0-9]{2,16}$/;

const langOf = (b) => (b?.lang === "en" ? "en" : "zh");
// id: Join's item id, so the page can ask later what came of one still being handed to the bot (items_status)
const item = (x) => ({
  ...ITEM_ID.test(String(x?.id || "")) ? { id: String(x.id) } : {},
  url: String(x?.url || x?.label || "").slice(0, LINK_MAX),
  status: x?.error ? "error" : String(x?.status || "error"),
  ...x?.note ? { note: String(x.note).slice(0, 300) } : {},
  ...x?.error ? { error: String(x.error).slice(0, 80) } : {},
});

async function addLinks(env, h, links, lang) {
  const q = new URLSearchParams({ handle: h, own: "1", lang });
  if (env.INTERCONTEXT_NETWORK === "off" && env.PERSON) {
    const profile = await Promise.resolve().then(() => doStub(env.PERSON, h).profile()).catch(() => null);
    const name = typeof profile?.name === "string" ? profile.name.trim().slice(0, 80) : "";
    if (name) q.set("name", name);
  }
  const r = await joinCall(env, `/join/api/mcp/context?${q}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ links }) })
    .catch(() => ({ status: 503, body: { error: "unavailable" } }));
  if (r.status !== 200 || r.body?.error) return { status: r.status === 200 ? 502 : r.status, body: { error: r.body?.error || "unavailable" } };
  return { status: 200, body: { links: (Array.isArray(r.body.added) ? r.body.added : []).map(item) } };
}

// what came of items added before (11-30): one Join answered "waiting" (read, still being handed to the bot) ends done,
// or error with why once Join gives up retrying; the page asks again until then. Only reads, never makes a draft
async function itemsStatus(env, h, ids, lang) {
  const q = new URLSearchParams({ handle: h, lang });
  const r = await joinCall(env, `/join/api/mcp/items?${q}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) })
    .catch(() => ({ status: 503, body: { error: "unavailable" } }));
  if (r.status !== 200 || r.body?.error) return { status: r.status === 200 ? 502 : r.status, body: { error: r.body?.error || "unavailable" } };
  const asked = new Set(ids);
  return { status: 200, body: { items: (Array.isArray(r.body.items) ? r.body.items : []).filter((x) => asked.has(String(x?.id || "")))
    .map((x) => ({ id: String(x.id), status: String(x.status || "error"), ...x.note ? { note: String(x.note).slice(0, 300) } : {} })) } };
}

// POST /self with { links_add: [url…] } | { source_drop: url } | { source_back: url } | { items_status: [id…] }; checked
// before anything is written
export async function selfMaterial(env, h, b) {
  if (!env.JOIN || !env.JOIN_CLAIM_KEY) return { status: 503, body: { error: "unavailable" } };
  const lang = langOf(b);
  if ("items_status" in b) {
    const ids = Array.isArray(b.items_status) ? [...new Set(b.items_status.map((x) => String(x ?? "").trim()))] : null;
    if (!ids?.length || ids.some((x) => !ITEM_ID.test(x))) return { status: 400, body: { error: "bad_value", field: "items_status" } };
    if (ids.length > SELF_STATUS_MAX) return { status: 400, body: { error: "too_many", field: "items_status", max: SELF_STATUS_MAX } };
    return itemsStatus(env, h, ids, lang);
  }
  if ("links_add" in b) {
    const links = Array.isArray(b.links_add) ? [...new Set(b.links_add.map((x) => String(x ?? "").trim()).filter(Boolean))] : null;
    if (!links?.length) return { status: 400, body: { error: "bad_value", field: "links_add" } };
    if (links.length > SELF_LINKS_MAX) return { status: 400, body: { error: "too_many", field: "links_add", max: SELF_LINKS_MAX } };
    if (links.some((x) => x.length > LINK_MAX)) return { status: 400, body: { error: "too_long", field: "links_add", max: LINK_MAX } };
    return addLinks(env, h, links, lang);
  }
  const url = String(("source_drop" in b ? b.source_drop : b.source_back) ?? "").trim();
  const field = "source_drop" in b ? "source_drop" : "source_back";
  if (!url || url.length > LINK_MAX) return { status: 400, body: { error: "bad_value", field } };
  if (field === "source_back") {
    // read again from its address: the new text takes the removed one's place (replaceSource finds it by its address)
    const r = await addLinks(env, h, [url], lang);
    return r.status === 200 ? { status: 200, body: { source: r.body.links[0] || { url, status: "error" } } } : r;
  }
  try {
    return { status: 200, body: { source: { url, ...await doStub(env.PERSON, h).sourceDrop(url, lang) } } };
  } catch (e) {
    // what the Durable Object threw comes back by its message (an RPC error keeps no status of its own)
    const missing = /no such source/.test(String(e?.message || ""));
    return { status: missing ? 404 : 503, body: { error: missing ? "not_found" : "unavailable" } };
  }
}

// POST /self/file?name=<file name>: one file, its bytes as the body, for handle h (checked by the caller as for /self)
export async function selfFile(req, env, h) {
  if (!env.JOIN || !env.JOIN_CLAIM_KEY) return { status: 503, body: { error: "unavailable" } };
  const u = new URL(req.url), name = String(u.searchParams.get("name") || "").split(/[\\/]/).pop().trim().slice(0, 120);
  const len = Number(req.headers.get("content-length"));
  if (!name) return { status: 400, body: { error: "bad_value", field: "name" } };
  if (!Number.isFinite(len) || len <= 0) return { status: 411, body: { error: "length_required" } };
  if (len > SELF_FILE_BYTES) return { status: 413, body: { error: "file_too_large", max: SELF_FILE_BYTES } };
  const q = new URLSearchParams({ handle: h, own: "1", lang: langOf({ lang: u.searchParams.get("lang") }), name });
  const r = await joinCall(env, `/join/api/mcp/file?${q}`, { method: "POST", body: req.body, duplex: "half",
    headers: { "content-type": req.headers.get("content-type") || "application/octet-stream", "content-length": String(len) } })
    .catch(() => ({ status: 503, body: { error: "unavailable" } }));
  if (r.status !== 200 || r.body?.error) return { status: r.status === 200 ? 502 : r.status, body: { error: r.body?.error || "unavailable" } };
  return { status: 200, body: { files: (Array.isArray(r.body.added) ? r.body.added : []).map((x) => ({ ...item(x), name })) } };
}
