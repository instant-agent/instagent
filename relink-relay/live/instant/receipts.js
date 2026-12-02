import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/receipts.js");
// Complete an empty answer using only the results actually obtained this turn.
export async function replyFromReceipts({ enabled, receipts, text, language }, generate, recordAttempt) {
  if (!enabled || !receipts?.length) return "";
  const started = Date.now();
  const messages = [
    { role: "system", content: `You answer one message in a chat at an event, from the results below only: they are what the tools just looked up for this message. Answer what was asked, short and plain, in ${language}. People are written by name with their @handle when the results give one. When the results found nobody or nothing, say so plainly. Never add a fact that is not in the results, never say something was sent or done, and do not mention tools or results.` },
    { role: "user", content: `Their message: ${String(text).slice(0, 600)}\n\nRESULTS:\n${JSON.stringify(receipts.slice(-6)).slice(0, 9000)}` }
  ];
  const reply = await generate(messages).catch((error) => {
    projectLog.error("from receipts", 12, error);
    return "";
  });
  recordAttempt?.({ tool: "reply", by: "fromReceipts", ms: Date.now() - started, n: receipts.length });
  return String(reply || "").trim();
}
// A line the model wrote next to calls that did something for them and showed their own receipt (a request or words passed
// on, a contact shared, something withdrawn): written before the results came back, it was a second receipt of its own,
// guessed (11-30, the iPhone test: "已经留给 Yi Peng…留言已经用完了" from the tool, then "这条已经留给…只能留这一句" from the
// model). Such a line is dropped, so one action has one receipt. A step where any call came back with something to read
// (a result, a refusal) keeps it, and so does a step with no such action.
// results: [{ tool, shown_to_them?, result? }]; isAct(tool): a tool that acts for them
export function sayBesideReceipts(say, calls, results, isAct) {
  const s = String(say || "").trim();
  if (!s || !results?.length) return s;
  const receiptsOnly = results.every((x) => x.shown_to_them && !x.result);
  return receiptsOnly && (calls || []).some((c) => isAct(String(c?.tool || ""))) ? "" : s;
}
