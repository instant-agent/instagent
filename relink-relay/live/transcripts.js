export const TG_STREAMS = {};
export const TG_TALKS = [];
export const TG_BASE = "";
export const tgFile = (t) => t?.md ? `${TG_BASE}${t.id}.md` : "";
// what the transcript tool returns to the model: the list (no talk asked), or one talk's text to answer from (11-06, the
// user: "如果非要在对话里问也行，就塞上下文"); text: that talk's file, read by the caller
export function transcriptsInfo(o = {}) {
  const note = "a Transgull transcript: the talk in detail, but not fully accurate, not reviewed by the speaker, for their own reference only and not to be shared further（详细，但不太准确，没有经过嘉宾审定，仅供个人参考，请勿对外传播）";
  if (o.talk) {
    const t = TG_TALKS.find((x) => x.id === o.talk);
    if (!t) return `No talk "${o.talk}" in the list: call transcript {} for the list.`;
    if (!o.text) return `${t.zh} / ${t.en} (${t.who}): no transcript text to read${t.done ? "" : " yet (it has not run or is still running)"}. Give the link instead${tgFile(t) ? `: ${tgFile(t)}` : `: ${TG_STREAMS[t.s].link} (ran ${t.at})`}.`;
    return `TRANSCRIPT of ${t.zh} / ${t.en} · ${t.who} · ran ${t.at}–${t.to}. It is ${note}. Answer what they asked from it, in their language and your own words, saying in a few words that it comes from that machine transcript; where it is unclear or garbled, say so rather than guess. The file to share if they want it whole: ${tgFile(t)}\n\n${o.text}`;
  }
  const rows = TG_TALKS.map((t) => `- ${t.id} · ${t.zh === t.en ? t.zh : `${t.zh} / ${t.en}`} · ${t.who} · ${t.done ? `ran ${t.at}–${t.to}` : `agenda ${t.at}–${t.to}, not transcribed yet when this list was made`} · ${tgFile(t) ? `file ${tgFile(t)}` : `stream ${TG_STREAMS[t.s].title}`}`);
  const streams = Object.values(TG_STREAMS).map((x) => `- ${x.title}: ${x.link}`);
  return `TRANSCRIPTS (Transgull, the event's simultaneous interpretation): find the talk they mean below, by its title, speaker or time. To share one: say in their language and your own words that there is ${note}, and give its file (that talk alone, Chinese and English, to read, copy or save); when the talk they mean is clear, that file is the answer, given at once, with no question back (11-06, the user: "他如果问的就是一个很具象的、你能锁定的，你就把那个md发给他就完了"); the whole half-day stream link only when they want it all together or the talk has no file. To answer a question on what was said in it: call transcript {talk: its id} and answer from the text it returns. Only links from this list; a talk not here has no transcript yet: say so plainly.\nSTREAMS (whole half days, mixed):\n${streams.join("\n")}\nTALKS (id · title · speaker · when · file):\n${rows.join("\n")}`;
}
// the part of a talk's file to read: their language's section (中文 / English), cut at cap characters
export function tgSection(md, zh, cap = 40000) {
  const s = String(md || ""), head = zh ? "\n## 中文\n" : "\n## English\n", i = s.indexOf(head);
  if (i < 0) return s.slice(0, cap);
  const j = s.indexOf("\n## ", i + head.length);
  const body = s.slice(i + head.length, j < 0 ? undefined : j).trim();
  return body.length > cap ? body.slice(0, cap) + " … [cut]" : body;
}
