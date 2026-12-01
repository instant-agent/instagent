// A visitor without an invitation on an event's web page (11-30, B15, the user: "未登录问议程、论文这类公开问题被拦是 bug，
// 应该正常回答"; networking stays by invitation). neu.rip sends such a visitor's message to /visitor/chat, never to /chat:
// the path is the mark, so a relay without this route answers it with an error and the page shows the invitation card as
// before. A turn that came that way runs inside VISITOR_TURN, held for that turn only and never stored, so the same
// contact coming back invited is not held to it. What the turn may reach is the event's public archive and its preset
// agents (the schedule, the papers); a people search, a word to anyone's bot, their own agent, codes and setup are not
// run, and the model is told to say that networking is by invitation.
import { AsyncLocalStorage } from "node:async_hooks";

export const VISITOR_TURN = new AsyncLocalStorage();
// {node} while a visitor's turn runs, else null
export const visitorNow = () => VISITOR_TURN.getStore() || null;

// the tools a visitor's turn may call: the programme, the event's own facts and terms, talk transcripts, and asking the
// event's archive or a preset agent (the schedule, the papers); every other tool reaches people or writes something
const OPEN = new Set(["programme", "welcome", "about_service", "transcript", "ask_person"]);

// the visitor's reach: the event's archive and preset agents only (both kind "archive", network/scope.js reachFor), and
// no people search behind it (findReach would tell how many people fit)
export function visitorReach(reach) {
  const pool = (reach.pool || []).filter((x) => x.kind === "archive");
  const keep = new Set(pool.map((x) => x.handle));
  const grants = Object.fromEntries(Object.entries(reach.grants || {}).filter(([h]) => keep.has(h)));
  const { findReach, gated, demo, ...rest } = reach;
  return { ...rest, pool, grants, visitor: true };
}

// whether a visitor's turn may run this call; resolve maps a typed handle to the one in the pool
export function visitorAllows(tool, args, pool, resolve = (h) => h) {
  if (!OPEN.has(tool)) return false;
  // (the programme's `related` says which of a session's or paper's people have a bot in the network: who is here)
  if (tool === "programme") return !args?.related;
  if (tool !== "ask_person") return true;
  const h = resolve(String(args?.handle || "").replace(/^@/, "").toLowerCase());
  return (pool || []).some((x) => x.handle === h && x.kind === "archive");
}

// whether a decided action stays within a visitor's reach: words, or a question for the archive or a preset agent
export function visitorAction(d, pool) {
  if (!d || d.action === "reply") return true;
  return d.action === "agent" && (pool || []).some((x) => x.handle === d.handle && x.kind === "archive");
}

// what a refused call hands back to the model
export const VISITOR_CLOSED = "closed: this visitor has no invitation. Finding or meeting people, asking or passing words to anyone's bot, building or setting up their own agent and codes are by invitation; the schedule and the papers are open. Say so in one short sentence, in their language, and that they can come in with the invitation link or code from their invitation on this page (Networking). Never ask them for links or lines about themselves.";

// the line in the harness's state for a visitor's turn
export function visitorState(net) {
  return `This is a visitor on ${net || "the event"}'s web page without an invitation. Open to them now: the schedule (the programme tool, the event's archive and its agenda agent) and the papers (its papers agent), answered fully. Networking is by invitation: finding or meeting people, asking or passing words to anyone's bot, building or setting up their own agent. For any of those, say in one short sentence that networking is by invitation and they can come in with the link or code from their invitation on this page (Networking); never start setup and never ask for links or lines about themselves.`;
}

// the answer when a turn decided outside a visitor's reach (no harness, or a decision that slipped past it)
export function visitorLine(zh) {
  return zh ? "认识人、给别人传话、建自己的 agent 需要邀请：点 Networking，用邀请里的链接或邀请码进来。日程和论文现在就可以问。"
    : "Networking is by invitation: tap Networking and come in with the link or code from your invitation. You can ask about the schedule and the papers now.";
}
