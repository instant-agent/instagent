import { llm, textModel } from "../model-client.js";
import { createLogger, traceContext } from "../observability.js";
import { doStub } from "../worker-runtime.js";
import { readDirectorySnapshot } from "../dir-store.js";
import { presetAgentFor, presetAgentAnswer } from "../preset-agents.js";
import { agentNote } from "../agent-api.js";
import { presetOf, presetFacts } from "./presets.js";
import { pronounOf } from "./lookup.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/context/ask-person.js");

// Asking a person, and what their bot is given about the others in the conversation (moved out of index.js, 11-30).
// The Worker supplies what belongs to the channels: `askEndpoint` asks the person's own connected service (null when
// they run none, { reply } when it answered, { failed: true, opts } when it did not, so the hosted snapshot answers
// with the options as they were filled in for the service); `chatShape` shapes a reply for chat bubbles;
// `shareRequest` puts the items the owner keeps for their yes to them; `finder` is the people-search speaker's id.
// `presetAnswer` and `model` are the preset agents' answer and the model call, replaced only in tests.
export function createAskPerson({ askEndpoint, chatShape, shareRequest, finder, presetAnswer = presetAgentAnswer, model = llm }) {
  // What a bot gets besides its own material when the conversation involves others: the thread so far (the asker and
  // every bot in it, since the last new-conversation break) and, for the people the question is about, their summary
  // and the passages of their own material closest to the question. All public layers; permissions come later.
  async function crossContext(env, route, pool, about, question, self, full = null) {
    const name = (h) => pool.find((a) => a.handle === h)?.name || h;
    // the full record when there is one (each turn whole), else the router's log (the gist of each turn)
    const src = full?.length ? full.map((r) => ({ from: r.speaker, text: r.text, seg: r.seg, at: r.at })) : route?.log || [];
    const brk = src.map((l) => l.from === "note").lastIndexOf(true);
    const since = src.slice(brk + 1);
    const rel = new Set([route?.seg, ...route?.related || []].filter(Boolean)), hasSeg = since.some((l) => l.seg);
    // the turns this message belongs to: its own topic and the earlier topics it builds on (the router's related_topics),
    // each turn whole; other topics only by name
    let inSeg = hasSeg && rel.size ? src.filter((l) => l.from !== "note" && rel.has(l.seg)) : since.slice(-6);
    // a guard against a runaway thread, not a relevance rule: past ~24k characters the oldest turns go first
    let total = 0;
    inSeg = inSeg.reverse().filter((l) => (total += String(l.text || "").length) <= 24e3).reverse();
    const earlier = hasSeg ? [...new Set(since.filter((l) => l.seg && !rel.has(l.seg)).map((l) => l.seg))].map((n) => route.topics?.[n]).filter(Boolean).slice(-3) : [];
    const who = (f) => f === "user" ? "asker" : f === self ? "you" : f === finder ? "people-search" : f === "net" ? "network" : "agent";
    const turns = inSeg.map((l) => ({ speaker: who(l.from), ...who(l.from) === "agent" ? { handle: l.from, name: name(l.from) } : {}, text: String(l.text || "") }));
    const label = (f) => f === "user" ? "User" : f === finder ? "People search" : f === "net" ? "The network" : `${name(f)} (@${f})${f === self ? " — that was you" : "'s bot"}`;
    const thread = [...earlier.length ? [`(Earlier in this thread, other topics: ${earlier.join("; ")})`] : [], ...inSeg.map((l) => `${label(l.from)}: ${String(l.text || "").trim()}`)];
    const hs = [...new Set((about || []).map((h) => String(h).replace(/^@/, "").toLowerCase()))].filter((h) => h !== self && pool.some((a) => a.handle === h)).slice(0, 4);
    let others = [];
    if (hs.length) {
      others = await Promise.all(hs.map(async (h) => {
        const st = doStub(env.PERSON, h);
        const [prof, dg, pr] = await Promise.all([st.profile().catch(() => ({})), st.digest().catch(() => ({})), pronounOf(env, h)]);
        return { handle: h, name: prof.name || name(h), affiliation: prof.affiliation || "", ...pr ? { pronoun: pr } : {}, summary: String(dg?.blurb || dg?.summary || prof.focus || "").slice(0, 400), passages: [] };
      }));
    }
    return { thread, others, turns, earlier };
  }

  // Ask a person: their own bot when they run one, else (or when it fails) the hosted agent. answered_by says which.
  async function askPerson(env, h, question, history = [], askerRole, onPara, opts = {}, meta = {}) {
    // an event's preset agent answers from the event's library (preset-agents.js), not from a profile
    const off = env.INTERCONTEXT_NETWORK === "off" ? null : presetAgentFor(h);
    if (off) {
      const dir = await readDirectorySnapshot(env) || [];
      const people = dir.filter((e) => e.handle !== h && (!opts.reach || opts.reach[e.handle])).map((e) => ({ handle: e.handle, name: e.name }));
      // opts.early (the main flow of plan C): nothing found comes back as unanswered before anything is written or sent
      // each call carries what it is for (bio-proxy's src), except on the test relay, whose calls are marked test
      const r = await presetAnswer(env, off, question, history, { people, early: opts.early === true, llm: (m, n, use) => model(env, m, n, false, textModel(env), false, null, null, env.RELAY_ENV === "staging" ? null : use || null) });
      // out at once as one part, so the cards of the people it names come after it
      if (onPara && r.answer) await onPara(chatShape(r.answer));
      return r;
    }
    // someone preset: the network answers about them from their public material (presets.js); nothing is noted in their
    // mailbox and their own service is not asked
    if (env.INTERCONTEXT_NETWORK !== "off" && await presetOf(env, h)) {
      const facts = await presetFacts(env, h, opts.lang ? /^zh/.test(opts.lang) : /[\u4e00-\u9fff]/.test(question));
      const r = await doStub(env.PERSON, h).ask(question, history, askerRole, onPara, { ...opts, preset: facts, logContext: traceContext() });
      return { ...r, answered_by: "network", preset: true };
    }
    const own = opts.hostedOnly || opts.photo !== void 0 ? null : await askEndpoint(env, h, question, history, askerRole, onPara, opts, meta);
    if (own?.reply) return own.reply;
    if (own?.opts) opts = own.opts;
    const r = await doStub(env.PERSON, h).ask(question, history, askerRole, onPara, { ...opts, logContext: traceContext() });
    if (r?.share_need?.length) await shareRequest(env, h, opts.grant?.asker || null, question, r.share_need).catch((e) => projectLog.error("share request", 620, e));
    await agentNote(env, h, { kind: "answered", by: "your hosted bot", asker_role: askerRole || null, question: String(question).slice(0, 1e3), answer: String(r?.answer || "").slice(0, 3e3) }).catch(() => {});
    return { ...r, answered_by: own ? "snapshot" : "hosted" };
  }

  return { crossContext, askPerson };
}
