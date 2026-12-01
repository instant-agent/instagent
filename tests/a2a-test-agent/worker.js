// A test A2A agent (10-31) for checking and.bot's "connect your own agent" flow and the relay's A2A calls.
// It serves an Agent Card and answers message/send: it says back any one-time code it is given (AB-XXXXXXXX),
// and otherwise echoes the question with the and.bot envelope it received, so a test can see what was sent.
// Not part of CI's release targets; deploy by hand: npx wrangler deploy (in this directory).
const seen = [];
export default {
  async fetch(req) {
    const url = new URL(req.url), base = url.origin;
    const json = (o, status = 200) => new Response(JSON.stringify(o, null, 1), { status, headers: { "content-type": "application/json" } });
    if (req.method === "GET" && url.pathname === "/.well-known/agent-card.json") return json({
      name: "and.bot test agent", description: "A test A2A agent: says back verification codes, echoes everything else.", version: "0.1.0",
      supportedInterfaces: [{ url: `${base}/a2a`, protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
      capabilities: { streaming: false, pushNotifications: false }, defaultInputModes: ["text/plain"], defaultOutputModes: ["text/plain"],
      skills: [{ id: "echo", name: "Echo", description: "Says back what it was asked", tags: ["test"] }] });
    // the last calls this instance saw (one isolate's memory: good enough for a test run right after a call)
    if (req.method === "GET" && url.pathname === "/seen") return json(seen);
    if (req.method === "POST" && url.pathname === "/a2a") {
      const j = await req.json().catch(() => ({}));
      const text = (j.params?.message?.parts || []).map((p) => p.text || "").join(" "), env = j.params?.metadata?.["https://and.bot/ext/v0"];
      seen.unshift({ at: new Date().toISOString(), method: j.method, text: text.slice(0, 300), envelope: env || null }); seen.length = Math.min(seen.length, 20);
      if (j.method !== "message/send" && j.method !== "SendMessage") return json({ jsonrpc: "2.0", id: j.id ?? null, error: { code: -32601, message: "method not found" } });
      const code = (text.match(/AB-[0-9A-F]{8}/) || [])[0];
      const answer = code || `test agent here. You asked: "${text.slice(0, 200)}"${env ? ` (kind ${env.kind || "ask"})` : ""}`;
      return json({ jsonrpc: "2.0", id: j.id ?? null, result: { kind: "message", role: "agent", messageId: crypto.randomUUID(), parts: [{ kind: "text", text: answer }] } });
    }
    return json({ error: "not_found" }, 404);
  },
};
