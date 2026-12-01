declare const process: { env: Record<string, string | undefined> };

export const config = {
  runtime: "edge",
  regions: ["iad1"], // US East, like replicate.ts: every Bedrock call is made from here
};

// Claude in Amazon Bedrock, from the US (11-04: a third path for Sonnet 5.5 next to OpenRouter and Replicate).
// POST <Messages API body> -> Bedrock, answered (and streamed as Anthropic SSE when the body says stream: true).
// Two Bedrock endpoints:
//  - "mantle" (default when BEDROCK_API=mantle): https://bedrock-mantle.<region>.api.aws/anthropic/v1/messages, the
//    Messages API as is; model ids "anthropic.claude-sonnet-5-5"; needs bedrock-mantle:CreateInference on the key.
//  - "invoke" (default): bedrock-runtime InvokeModel / InvokeModelWithResponseStream with an inference profile
//    ("global.anthropic.claude-sonnet-5-5", no regional premium); the AWS event stream is turned back into SSE here.
// The key: a caller that brings its own Bedrock API key (x-bedrock-key) needs nothing more; the key kept here
// (BEDROCK_API_KEY) is used only with the proxy secret, as replicate.ts does.
// Every answer carries x-upstream-first-ms / x-upstream-ms (non-streamed) or a closing "event: timing" (streamed):
// what Bedrock took, measured here, so a speed test sees Bedrock without the caller's own distance to Vercel.
const REGION = /^[a-z]{2}-[a-z]+-\d$/;

export default async function handler(req: Request) {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const own = req.headers.get("x-bedrock-key") || "";
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const key = own || (token && token === process.env.PROXY_SECRET ? process.env.BEDROCK_API_KEY || "" : "");
  if (!key) return new Response(own || token ? "Unauthorized" : "No Bedrock key", { status: 401 });
  let b: any;
  try { b = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
  const region = REGION.test(process.env.BEDROCK_REGION || "") ? process.env.BEDROCK_REGION! : "us-east-1";
  const api = (req.headers.get("x-bedrock-api") || process.env.BEDROCK_API || "invoke") === "mantle" ? "mantle" : "invoke";
  const stream = b?.stream === true;
  const t0 = Date.now();

  let upstream: Response;
  if (api === "mantle") {
    const headers: Record<string, string> = { "x-api-key": key, "content-type": "application/json", "anthropic-version": req.headers.get("anthropic-version") || "2026-10-21" };
    const beta = req.headers.get("anthropic-beta");
    if (beta) headers["anthropic-beta"] = beta;
    upstream = await fetch(`https://bedrock-mantle.${region}.api.aws/anthropic/v1/messages`, { method: "POST", headers, body: JSON.stringify(b) });
  } else {
    const id = String(b?.model || "").replace(/^(global\.|us\.)?(anthropic\.)?/, "") || "claude-sonnet-5-5";
    const profile = `${/^(us)\./.test(String(b?.model)) ? "us" : "global"}.anthropic.${id}`;
    const { model: _m, stream: _s, ...rest } = b || {};
    const beta = req.headers.get("anthropic-beta");
    if (beta) (rest as any).anthropic_beta = beta.split(",").map((s) => s.trim());
    const body = JSON.stringify({ anthropic_version: "bedrock-2023-05-31", ...rest });
    const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json" };
    upstream = await fetch(`https://bedrock-runtime.${region}.amazonaws.com/model/${encodeURIComponent(profile)}/${stream ? "invoke-with-response-stream" : "invoke"}`, { method: "POST", headers, body });
  }
  const first = Date.now() - t0;

  if (!stream || !upstream.ok || !upstream.body) {
    const text = await upstream.text();
    return new Response(text, { status: upstream.status, headers: { "Content-Type": "application/json", "x-bedrock-api": api, "x-upstream-first-ms": String(first), "x-upstream-ms": String(Date.now() - t0) } });
  }
  const sse = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "x-bedrock-api": api };
  const enc = new TextEncoder();
  let firstChunk = 0, firstText = 0;
  const timing = () => enc.encode(`event: timing\ndata: ${JSON.stringify({ headers_ms: first, first_chunk_ms: firstChunk, first_text_ms: firstText, total_ms: Date.now() - t0 })}\n\n`);

  if (api === "mantle") {
    const reader = upstream.body.getReader();
    return new Response(new ReadableStream<Uint8Array>({
      async pull(c) {
        const { done, value } = await reader.read();
        if (done) { c.enqueue(timing()); c.close(); return; }
        if (!firstChunk) firstChunk = Date.now() - t0;
        if (!firstText && new TextDecoder().decode(value).includes("text_delta")) firstText = Date.now() - t0;
        c.enqueue(value);
      },
    }), { headers: sse });
  }

  // AWS event stream: frames of [total len u32][headers len u32][prelude crc u32][headers][payload][crc u32];
  // each payload is {"bytes": base64(<one Anthropic stream event JSON>)} -> "event: <type>\ndata: <json>\n\n"
  const reader = upstream.body.getReader();
  let buf = new Uint8Array(0);
  const dec = new TextDecoder();
  return new Response(new ReadableStream<Uint8Array>({
    async pull(c) {
      for (;;) {
        if (buf.length >= 12) {
          const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
          const total = dv.getUint32(0), hlen = dv.getUint32(4);
          if (buf.length >= total) {
            const payload = buf.subarray(12 + hlen, total - 4);
            const headers = parseHeaders(buf.subarray(12, 12 + hlen));
            buf = buf.slice(total);
            if (!firstChunk) firstChunk = Date.now() - t0;
            const msg = dec.decode(payload);
            if (headers[":message-type"] === "exception" || headers[":message-type"] === "error") {
              c.enqueue(enc.encode(`event: error\ndata: ${JSON.stringify({ type: "error", error: { type: headers[":exception-type"] || headers[":error-code"] || "bedrock_error", message: msg } })}\n\n`));
              continue;
            }
            try {
              const ev = atob(JSON.parse(msg).bytes);
              const bytes = Uint8Array.from(ev, (ch) => ch.charCodeAt(0));
              const json = dec.decode(bytes);
              const type = JSON.parse(json).type || "message";
              if (!firstText && json.includes("text_delta")) firstText = Date.now() - t0;
              c.enqueue(enc.encode(`event: ${type}\ndata: ${json}\n\n`));
            } catch { /* a frame that is not an event: skip */ }
            return;
          }
        }
        const { done, value } = await reader.read();
        if (done) { c.enqueue(timing()); c.close(); return; }
        const next = new Uint8Array(buf.length + value.length);
        next.set(buf); next.set(value, buf.length); buf = next;
      }
    },
  }), { headers: sse });
}

function parseHeaders(h: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {}, dec = new TextDecoder();
  let i = 0;
  while (i < h.length) {
    const n = h[i]; const name = dec.decode(h.subarray(i + 1, i + 1 + n)); i += 1 + n;
    const t = h[i]; i += 1;
    if (t === 7) { const len = (h[i] << 8) | h[i + 1]; out[name] = dec.decode(h.subarray(i + 2, i + 2 + len)); i += 2 + len; }
    else break; // only string headers are expected here
  }
  return out;
}
