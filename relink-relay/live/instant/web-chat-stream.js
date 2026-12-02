import { createLogger, logEvent } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/web-chat-stream.js");
import { showDeep } from "../handles.js";

// Each line is a complete JSON event. The turn continues if the browser stops reading.
// beforeReply(result, send): a last line before the reply (a knock or an open that landed during the turn, as cards)
// onDone(): once the turn is over, after a missed reply is kept (so a page asking /held never hears "not busy" before
// the reply is there to take)
export function streamWebChat(ctx, { text, run, staging, headers, onMissedReply, onError, beforeReply, onDone, onReplyClosed }) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let gone = false;
  const send = (event) => {
    if (gone) return Promise.resolve();
    const line = JSON.stringify(showDeep(event)) + "\n";
    return writer.write(encoder.encode(line)).catch(() => { gone = true; });
  };

  const work = (async () => {
    const heartbeat = setInterval(() => { send({ type: "ping", t: Date.now() }); }, 4000);
    try {
      await send({ type: "ack" });
      let parts = 0;
      // extra.cards: the people of this part as data, for the page's own cards (CARDS_DATA, instant/card-data.js)
      const onPart = (text, extra) => {
        parts++;
        return send({ type: "part", text, ...extra?.cards ? { cards: extra.cards } : {}, ...extra?.papers ? { papers: extra.papers } : {} });
      };
      const onStatus = (text) => send({ type: "status", text });
      const result = await run(onPart, onStatus).catch(async (error) => {
        // Once a paragraph has been sent, another run could repeat it.
        if (parts) throw error;
        projectLog.error("web turn failed, retrying", 32, error);
        // (a chat object reset because new code arrived needs a moment before it answers again: 11-25, the retry right
        // after "Durable Object reset because its code was updated" failed the same way)
        if (/reset because its code was updated/i.test(String(error?.message || error))) await new Promise((r) => setTimeout(r, 1500));
        return run(onPart, onStatus);
      });
      if (!parts && !String(result?.reply || "").trim()) {
        projectLog.error("web turn empty", 39, JSON.stringify({ to: result?.to || null, layer: result?.layer || null }));
        await onPart(/[\u3400-\u9fff]/.test(text) ? "这次没拿到回答，再问一次就好。" : "I didn't get an answer for that one; please ask again.");
      }
      if (beforeReply) await beforeReply(result, send);
      await send({
        type: "reply",
        reply: result.reply,
        to: result.to,
        message_id: result.message_id,
        parts: result.parts || 0,
        ...(result.apps ? { apps: true } : {}),
        ...(result.conn ? { conn: true } : {}),
        ...(result.about ? { about: { handle: result.about.handle || null, name: String(result.about.name || "").slice(0, 80) } } : {}),
      });
      if (staging) {
        const trace = result.trace || {};
        await send({
          type: "trace",
          at: trace.at || new Date().toISOString(),
          said: trace.said ?? text.slice(0, 80),
          as: trace.as || null,
          exit: { layer: result.layer || null, action: result.decision?.action || null, to: result.to || null },
          parts,
          total_ms: trace.t0 ? Date.now() - trace.t0 : null,
          steps: trace.steps || [],
          held: trace.held || [],
          judge: trace.judge || null,
          jev: trace.jev || null,
          find: trace.find || null,
          // a stand-in's turn says so, with what it recorded where something would have been sent (11-25: these two were
          // set on the relay's trace and dropped here, so a recorded request looked like a sent one to the test)
          ...(trace.stand_in ? { stand_in: true, effects: trace.effects || [] } : {}),
        });
      }
      if (String(result?.reply || "").trim()) {
        if (onReplyClosed) await onReplyClosed(result.reply, gone).catch((e) => projectLog.error("web reply recovery", 0, e));
        if (gone) await onMissedReply(result.reply);
      }
    } catch (error) {
      projectLog.error("web turn failed twice", 75, String(error?.stack || error?.message || error).slice(0, 1500));
      await onError(error);
      await send({ type: "part", text: /[\u3400-\u9fff]/.test(text) ? "这次没答上来，稍后再问一次就好。" : "That one didn't come through; please ask again in a moment." });
      await send({ type: "error", error: "turn_failed" });
    } finally {
      clearInterval(heartbeat);
      if (onDone) await Promise.resolve().then(onDone).catch((e) => projectLog.error("web turn done", 83, e));
      await writer.close().catch(() => {});
      logEvent("channel.receipt", { channel: "web", outcome: gone ? "unknown" : "stream_closed" });
    }
  })();
  if (ctx?.waitUntil) ctx.waitUntil(work);
  return new Response(readable, { headers: {
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    "x-content-type-options": "nosniff",
    ...headers,
  } });
}
