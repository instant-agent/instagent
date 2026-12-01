declare const process: { env: Record<string, string | undefined> };

export const config = {
  runtime: "edge",
  regions: ["iad1"], // US East, like completions.ts: every Replicate call is made from here
};

// Replicate, from the US (11-03: OpenRouter restricted the account from Anthropic, Google and OpenAI models; Sonnet now
// comes from Replicate, and every call to it is made from this function, the workers' and the experiments' alike).
// POST {method?, path, body?, wait?, nowait?} or {stream} -> the same request to https://api.replicate.com<path>, answered as Replicate answers.
// path: /v1/models/<owner>/<name>, /v1/models/<owner>/<name>/predictions or /v1/predictions/<id> only.
// The key: a caller that brings its own (x-rep-key) needs nothing more, it pays for itself; the key kept here
// (REPLICATE_API_TOKEN) is used only with the proxy secret, as completions.ts uses its OpenRouter key.
const PATH = /^\/v1\/(models\/[a-z0-9-]+\/[a-z0-9._-]+(\/predictions)?|predictions\/[a-z0-9]+(\/cancel)?)$/;

export default async function handler(req: Request) {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const own = req.headers.get("x-rep-key") || "";
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const key = own || (token && token === process.env.PROXY_SECRET ? process.env.REPLICATE_API_TOKEN || "" : "");
  if (!key) return new Response(own || token ? "Unauthorized" : "No Replicate key", { status: 401 });
  let b: any;
  try { b = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
  // a prediction's stream (11-04): {stream: <its urls.stream>} is read here and passed on as Replicate writes it
  if (typeof b?.stream === "string") {
    let u: URL;
    try { u = new URL(b.stream); } catch { return new Response("Bad stream URL", { status: 400 }); }
    if (u.protocol !== "https:" || !/(^|\.)replicate\.(com|net|delivery)$/.test(u.hostname)) return new Response("Stream host not allowed", { status: 400 });
    const s = await fetch(u.toString(), { headers: { Authorization: `Bearer ${key}`, Accept: "text/event-stream", "Cache-Control": "no-store" } });
    return new Response(s.body, { status: s.status, headers: { "Content-Type": s.headers.get("Content-Type") || "text/event-stream", "Cache-Control": "no-store" } });
  }
  const path = String(b?.path || ""), method = b?.method === "GET" ? "GET" : "POST";
  if (!PATH.test(path)) return new Response("Path not allowed", { status: 400 });
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  // a prediction waits for its answer up to 60 s (Replicate's sync mode); the caller polls /v1/predictions/<id> after
  if (method === "POST" && /\/predictions$/.test(path) && !b.nowait) headers.Prefer = `wait=${Math.min(60, Math.max(1, Number(b.wait) || 60))}`;
  const upstream = await fetch(`https://api.replicate.com${path}`, { method, headers, ...method === "POST" ? { body: JSON.stringify(b.body || {}) } : {} });
  return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("Content-Type") || "application/json" } });
}
