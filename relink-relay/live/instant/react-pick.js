// The reaction put on a person's message the moment it arrives (Feishu, iMessage, WhatsApp), chosen by what the message
// means, so reactions vary with the message and feel warm rather than always the same face. A small fast model reads the message and names one kind; each kind has a few faces, picked by the message id so
// the same kind does not always get the same one. The "working" kinds (looking, on it) come off when the answer is done;
// the warm ones (a wave, a heart, a laugh) stay, as a person's would. No answer in time: one of the working faces.
import { llm, withTimeout } from "../model-client.js";
import { createLogger } from "../observability.js";
const projectLog = createLogger("react-pick");

export const REACT_MODEL = "anthropic/claude-haiku-5.5";
// kind: [what it is for, working?, [unicode, Feishu emoji_type]...]
export const REACT_KINDS = {
  hello: ["a greeting, checking in", false, ["\u{1F44B}", "WAVE"], ["\u{1F60A}", "SMILE"]],
  thanks: ["thanks, appreciation", false, ["❤️", "HEART"], ["\u{1FAF6}", "FINGERHEART"], ["\u{1F917}", "HUG"]],
  comfort: ["tired, stressed, a hard day, bad news", false, ["\u{1F917}", "HUG"], ["❤️", "HEART"]],
  cheer: ["good news, excitement, praise, something shipped or won", false, ["\u{1F389}", "PARTY"], ["\u{1F44F}", "APPLAUSE"], ["\u{1F525}", "Fire"]],
  laugh: ["a joke, laughing", false, ["\u{1F602}", "LAUGH"], ["\u{1F606}", "CHUCKLE"]],
  agree: ["ok, yes, sounds good, agreeing to something", false, ["\u{1F44D}", "THUMBSUP"], ["\u{1F44C}", "OK"]],
  people: ["wants to find, meet or be introduced to someone", true, ["\u{1F440}", "GLANCE"], ["\u{1F50D}", "OnIt"]],
  meet: ["coffee, a meal, drinks, a get-together", true, ["☕", "Coffee"], ["\u{1F37B}", "BubbleTea"]],
  agenda: ["talks, sessions, the schedule, where and when", true, ["\u{1F4C5}", "StatusReading"], ["\u{1F4CC}", "OnIt"]],
  material: ["sends a link, a file, a paper or their own material", true, ["\u{1F4E5}", "Get"], ["✅", "CheckMark"]],
  think: ["a question to think about, an opinion asked, an idea", true, ["\u{1F914}", "THINKING"], ["\u{1F4A1}", "StatusFlashOfInspiration"]],
  task: ["asks for something to be done or written", true, ["\u{1FAE1}", "OnIt"], ["✍️", "Typing"]]
};
const WORKING = ["people", "think", "task"];
const hash = (s) => { let n = 0; for (const c of String(s)) n = n * 31 + c.charCodeAt(0) >>> 0; return n; };
function face(kind, id) {
  const k = REACT_KINDS[kind], faces = k.slice(2), [e, fs] = faces[hash(id) % faces.length];
  return { kind, e, fs, working: k[1] };
}
export const reactFallback = (id) => face(WORKING[hash(`${id}w`) % WORKING.length], id);

const PROMPT = `Someone just sent this message to their assistant in a chat app. Pick the one reaction a warm, attentive friend would put on it right away. Kinds:\n${Object.entries(REACT_KINDS).map(([k, v]) => `- ${k}: ${v[0]}`).join("\n")}\nAnswer with the kind only, one word.`;
// { kind, e (the emoji), fs (Feishu's emoji_type), working }
export async function reactPick(env, text, id, o = {}) {
  const t = String(text || "").trim().slice(0, 500);
  if (!t) return reactFallback(id);
  try {
    const call = o.complete || ((msgs) => llm(env, msgs, 8, true, REACT_MODEL, true));
    const out = await withTimeout(call([{ role: "system", content: PROMPT }, { role: "user", content: t }]), o.ms || 1800, "react pick");
    const kind = String(out || "").toLowerCase().match(/[a-z]+/g)?.find((w) => REACT_KINDS[w]);
    if (kind) return face(kind, id);
  } catch (e) { projectLog.error("react pick", 1, String(e?.message || e).slice(0, 120)); }
  return reactFallback(id);
}

// A working reaction is taken off when the turn ends. The reaction goes on in the background, so the turn may end first:
// what went on is kept by message (react:<chan>:<id>), and a turn that ends before it learns of it leaves "done" there,
// so the reaction is taken off the moment it lands.
const RK = (chan, id) => `react:${chan}:${id}`;
export async function reactPut(env, chan, id, v, unreact) {
  if (!env.RL || !id) return;
  const prev = await env.RL.get(RK(chan, id), "json").catch(() => null);
  if (prev?.done) return unreact(v);
  await env.RL.put(RK(chan, id), JSON.stringify({ v }), { expirationTtl: 3600 }).catch(() => {});
}
// at the turn's end: what to take off, or null (and "done" left for a reaction still on its way)
export async function reactTake(env, chan, id) {
  if (!env.RL || !id) return null;
  const got = await env.RL.get(RK(chan, id), "json").catch(() => null);
  if (got?.v) { await env.RL.delete(RK(chan, id)).catch(() => {}); return got.v; }
  await env.RL.put(RK(chan, id), JSON.stringify({ done: true }), { expirationTtl: 600 }).catch(() => {});
  return null;
}
