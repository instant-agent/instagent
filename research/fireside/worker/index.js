// fireside-llm: a thin, authenticated door to bio-proxy's LLM entrypoint for the local fireside prototype.
// POST /chat    {model, max_tokens, messages, reasoning?}  → {ok, status, text}
// POST /stream  {model, max_tokens, messages, reasoning?}  → the reply text as it is generated, ending with NUL + "END:<finish reason>"
// POST /decide  {model?, state, questions}                 → Jev's typed answers with probabilities (bio-proxy LLM.decide)
// All need the header x-fireside-key: <FIRESIDE_KEY secret>. The OpenRouter key stays in bio-proxy; this Worker never sees it.
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method !== "POST" || !["/chat", "/stream", "/decide"].includes(url.pathname)) return new Response("not found", { status: 404 });
    if (!env.FIRESIDE_KEY || req.headers.get("x-fireside-key") !== env.FIRESIDE_KEY) return new Response("unauthorized", { status: 401 });
    let body;
    try { body = await req.json(); } catch { return Response.json({ ok: false, error: "bad json" }, { status: 400 }); }
    if (url.pathname === "/decide") {
      const r = await env.BIO_LLM.decide({ model: body.model, state: body.state, questions: body.questions });
      return Response.json(r, { status: r.ok ? 200 : 502 });
    }
    const call = {
      // Claude models, plus DeepSeek V4.1 Flash for cheap clean-up of speech-to-text.
      model: /^anthropic\/claude-/.test(body.model || "") || body.model === "deepseek/deepseek-v4.1-flash" ? body.model : "anthropic/claude-sonnet-5.5",
      max_tokens: body.max_tokens || 2000,
      messages: body.messages || [],
      // false or an effort level (minimal … xhigh); bio-proxy without the switch ignores it.
      ...(body.reasoning !== undefined ? { reasoning: body.reasoning } : {}),
    };
    if (url.pathname === "/stream") {
      try {
        const s = await env.BIO_LLM.chatStream({ ...call, end_marker: true });
        return new Response(s, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
      } catch (e) {
        return new Response(String(e.message || e), { status: 502 });
      }
    }
    const r = await env.BIO_LLM.chat(call);
    return Response.json(r, { status: r.ok ? 200 : 502 });
  },
};
