// /api/* and /d/* for the Vercel copy of lab.and.bot, passed on to lab.and.bot from a function in US West (sfo1).
// A plain rewrite would leave from the edge next to the visitor (Hong Kong for mainland China), the relay would then
// run in Cloudflare's Hong Kong colo, and OpenRouter refuses model calls from there.
const ORIGIN = "https://lab.and.bot";
const KEEP = ["content-type", "accept", "accept-language", "user-agent"];

async function pass(req) {
  const u = new URL(req.url);
  const path = u.searchParams.get("__p") || "/";
  u.searchParams.delete("__p");
  const qs = u.searchParams.toString();
  const h = new Headers();
  for (const k of KEEP) { const v = req.headers.get(k); if (v) h.set(k, v); }
  const init = { method: req.method, headers: h, redirect: "manual" };
  if (req.method !== "GET" && req.method !== "HEAD") { init.body = req.body; init.duplex = "half"; }
  const r = await fetch(ORIGIN + path + (qs ? "?" + qs : ""), init);
  const out = new Headers(r.headers);
  out.delete("content-encoding"); out.delete("content-length"); out.delete("transfer-encoding");
  return new Response(r.body, { status: r.status, headers: out });
}

export const GET = pass, POST = pass, HEAD = pass;
