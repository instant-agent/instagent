// Limits on JSON-RPC calls from outside (MCP connectors, A2A). Ported from PR #5 by QiShaoXuan (10-31): a batch is
// at most RPC_BATCH_MAX requests (a larger one gets one error and none of it runs), and a body at most RPC_BODY_MAX
// bytes, by Content-Length and by what is actually read (the header can be missing or wrong).
export const RPC_BATCH_MAX = 8;
export const RPC_BODY_MAX = 64 * 1024;

// -> { tooLarge: true } | { value } (value null when the body is not JSON)
export async function readRpcBody(req, max = RPC_BODY_MAX) {
  const len = Number(req.headers.get("content-length"));
  if (Number.isFinite(len) && len > max) return { tooLarge: true };
  if (!req.body) return { value: null };
  const reader = req.body.getReader(), chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); return { tooLarge: true }; }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { buf.set(c, at); at += c.byteLength; }
  try { return { value: JSON.parse(new TextDecoder().decode(buf)) }; } catch { return { value: null }; }
}

// a batch over the cap, or an empty one: one error for the whole batch (JSON-RPC 2.0), else null
export function batchError(msg, max = RPC_BATCH_MAX) {
  if (!Array.isArray(msg)) return null;
  if (!msg.length) return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request: empty batch" } };
  if (msg.length > max) return { jsonrpc: "2.0", id: null, error: { code: -32600, message: `Batch too large: at most ${max} requests` } };
  return null;
}

export const tooLargeRpc = (id = null) => ({ jsonrpc: "2.0", id, error: { code: -32600, message: `Request body too large: at most ${RPC_BODY_MAX} bytes` } });
