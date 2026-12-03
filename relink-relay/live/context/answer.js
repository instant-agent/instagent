import { createLogger } from "../observability.js";
import { fileLinks } from "./file-share.js";
import { assetOrigin } from "../hosts.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/context/answer.js");
// One person-agent answer, from the first model pass through paragraph delivery, lookups and saved documents.
export function splitParas(t) {
  return String(t || "").split(/\n[ \t]*\n/).map((x) => x.replace(/^\n+|\s+$/g, "")).filter((x) => x.trim());
}
export function paragraphs(emit) {
  let n = 0;
  return async (sofar, done) => {
    const ps = splitParas(sofar);
    const ready = done ? ps.length : ps.length - 1;
    while (n < ready) await emit(ps[n++]);
  };
}

export async function generateAnswer({ profile, citationFor = (id) => id, files, question, history, markup, onPara, systemPrompt, lookup, complete, fileLink = null, docOrigin = assetOrigin() }) {
  // FILE: a file of theirs handed whole (file-share.js): the marker becomes its name and a private link, made once per file
  const sent = [], made = new Map();
  const linkOnce = (cid) => { const k = String(cid).toUpperCase(); if (!made.has(k)) made.set(k, Promise.resolve(fileLink ? fileLink(k) : null)); return made.get(k); };
  const withFiles = (t) => /\[\[FILE:/i.test(t) ? fileLinks(t, linkOnce, sent) : t;
  // QUOTE: the bot's own words, set apart as its original words with where it said them (the bot's own reference;
  // the network does not check them); italic on iMessage / WhatsApp
  const quotes = (t) => String(t).replace(/\[\[QUOTE:\s*([\s\S]*?)\]\]/gi, (_, raw) => {
    const cut = raw.lastIndexOf("|"), src = cut > 0 ? raw.slice(cut + 1).trim() : "";
    const q = (cut > 0 ? raw.slice(0, cut) : raw).replace(/\s+/g, " ").trim().replace(/^["“”「」『』]+|["“”「」『』]+$/g, "");
    if (!q) return "";
    const body = markup && !/[_*~]/.test(q) ? `_「${q}」_` : `「${q}」`;
    return `\n▎ ${body}${src ? `\n▎ — ${src.slice(0, 120)}` : ""}\n`;
  });
  // MARKDOWN (formerly DOC): kept as a page (KV doc:<id>, <relay>/md/<id>); while it is being written nothing of it reaches
  // the chat, and when it closes its link goes where it was
  const docs = [];
  let inDoc = null;
  const saveDoc = async (title, md) => {
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12), t = String(title || "").trim().slice(0, 120) || "Markdown";
    await files.put(`doc:${id}`, JSON.stringify({ handle: profile.handle, name: profile.name, title: t, md: String(md || "").trim().slice(0, 1e5), at: new Date().toISOString() }), { expirationTtl: 180 * 86400 });
    docs.push({ id, title: t, url: `${docOrigin}/md/${id}` });
    return `\u{1F4C4} ${t}\n${docs.at(-1).url}`;
  };
  const docFilter = async (t) => {
    let out = "", rest = String(t);
    for (;;) {
      if (inDoc) {
        const e = rest.search(/\[\[\/(?:MARKDOWN|MD|DOC)\]\]/i);
        if (e < 0) { inDoc.md += rest + "\n\n"; return out; }
        inDoc.md += rest.slice(0, e);
        out += (out ? "\n" : "") + await saveDoc(inDoc.title, inDoc.md);
        inDoc = null; rest = rest.slice(e).replace(/^\[\[\/(?:MARKDOWN|MD|DOC)\]\]/i, "");
        continue;
      }
      const m = rest.match(/\[\[(?:MARKDOWN|MD|DOC):\s*([^\]\n]*)(?:\]\]|\n|$)/i);
      if (!m) return out + rest;
      out += rest.slice(0, m.index);
      inDoc = { title: m[1], md: "" };
      rest = rest.slice(m.index + m[0].length);
    }
  };
  // each pass of the answer counts its own paragraphs: with one counter, a line said before a look-up made the answer
  // after it start at its second paragraph
  const mkP = () => paragraphs(async (t) => { t = await withFiles(await docFilter(t)); const x = quotes(t).replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, "").replace(/\s*\[\[(?:DECK|DRAW):[^\]]*\]\]/gi, "").trim(); return x ? onPara(x) : void 0; });
  let curP = onPara ? mkP() : null;
  const emitP = onPara ? (t, done) => curP(t, done) : null, newPass = () => { if (onPara) curP = mkP(); };
  // a reply that starts with [[LOOKUP: ...]] never reaches the asker: we look it up and ask again
  let look = null;
  const gate = emitP ? async (t, done) => { const i = t.search(/\[\[LOOKUP/i); if (i < 0) return emitP(t, done); look = t.slice(i); if (t.slice(0, i).trim()) await emitP(t.slice(0, i).trim(), done); } : null;
  const msgs = (sysText) => [{ role: "system", content: sysText }, ...history.slice(-10), { role: "user", content: question }];
  // look things up in a loop before answering: each pass may ask for one more look-up (up to 3), what was found is
  // added as [S0], [S01]...; only the first look-up says so in the chat, the rest happen quietly
  let answer = await complete(msgs(systemPrompt(true)), gate);
  if (/\[\[LOOKUP/i.test(answer)) look = answer.slice(answer.search(/\[\[LOOKUP/i));
  let extras = "", looked = null;
  const lookups = [];
  for (let k = 0; look && k < 3; k++) {
    const target = ((look.match(/\[\[LOOKUP:\s*([^\]]+)\]\]/i) || [])[1] || "").trim();
    look = null;
    if (!target || lookups.some((x) => x.target === target)) break;
    looked = await lookup(target).catch(() => null);
    lookups.push({ target, found: !!looked });
    projectLog.log("lookup", 75, profile.handle, k, Boolean(looked), looked ? looked.text.length : 0);
    extras += looked ? `\n\n[S0${k || ""}] ${looked.label} (looked up just now)\n${looked.text}` : `\n\n(You looked up ${target.slice(0, 200)} and found nothing.)`;
    const more = k < 2;
    newPass();
    answer = await complete(msgs(systemPrompt(more, extras)), more ? gate : emitP);
    if (more && /\[\[LOOKUP/i.test(answer)) look = answer.slice(answer.search(/\[\[LOOKUP/i));
  }
  // a last pass that still asked for a look-up: answer with what was gathered
  if (/\[\[LOOKUP/i.test(answer)) { newPass(); answer = await complete(msgs(systemPrompt(false, extras)), emitP); }
  // the pictures the bot asked for, taken out of its answer
  // a document still open when the answer ended is kept too; the answer itself keeps the links, not the documents
  if (inDoc && onPara) { const line = await saveDoc(inDoc.title, inDoc.md); inDoc = null; await onPara(line); }
  let di = 0;
  for (const m of [...answer.matchAll(/\[\[(?:MARKDOWN|MD|DOC):\s*([^\]\n]*)(?:\]\])?([\s\S]*?)(?:\[\[\/(?:MARKDOWN|MD|DOC)\]\]|$)/gi)]) {
    const line = docs[di] ? `\u{1F4C4} ${docs[di].title}\n${docs[di].url}` : await saveDoc(m[1], m[2]);
    di++;
    answer = answer.replace(m[0], `\n${line}\n`);
  }
  answer = await withFiles(answer);
  const draws = [...answer.matchAll(/\[\[(?:DECK|DRAW):\s*([^\]]+)\]\]/gi)].map((m) => m[1].trim()).filter(Boolean).slice(0, 3);
  answer = quotes(answer.replace(/\s*\[\[(?:DECK|DRAW):[^\]]*\]\]/gi, "")).trim();
  const cited = new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]));
  const citations = (profile.sourceIndex || []).filter((s) => cited.has(citationFor(s.id)));
  return { answer, citations, draws, docs, extras, lookup: lookups.length ? lookups : null, ...sent.length ? { files: sent } : {} };
}
