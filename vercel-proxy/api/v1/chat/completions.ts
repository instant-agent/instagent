declare const process: { env: Record<string, string | undefined> };

export const config = {
  runtime: "edge",
  regions: ["iad1"], // US East — fixed region, not edge-distributed
};

export default async function handler(req: Request) {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-or-key",
      },
    });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  // Verify proxy secret
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || token !== process.env.PROXY_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Prefer the key the caller forwards (x-or-key, readable only after the
  // PROXY_SECRET check above) so the OpenRouter key lives in one place — the
  // Cloudflare secret. A stale copy here silently broke CN/HK users after the
  // 2026-07-31 key rotation. The env var remains as a fallback.
  const orKey = req.headers.get("x-or-key") || process.env.OPENROUTER_API_KEY;
  if (!orKey) {
    return new Response("No OpenRouter key", { status: 500 });
  }

  // Forward to OpenRouter
  const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orKey}`,
    },
    body: req.body,
  });

  // Pass through response (streaming or not)
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
