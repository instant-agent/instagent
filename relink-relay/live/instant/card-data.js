// The people a web reply shows, as data for the page's own cards (E3, 11-25: the user approved the new person card;
// spec: hub doc 设计/neu.rip-Mutual与人物卡-1125.md §3). One model call per person, from their real material only:
// a verdict (a line about these two people that makes them want to meet), 2–3 points, 3–4 badges. IM keeps pictures.
import { shape } from "../llm-json.js";

export const CARD_DATA_SHAPE = shape({ verdict: "string", points: ["string"], badges: [{ k: "work|seek|taste|stack|skill|interest", label: "string", "g?": "string" }], written: "boolean" });
// the pictures the no-photo card can draw for a badge (11-28, component's octopus figure: it wears or holds one object
// per badge; the user: "标签图标本身可能不是很个性化"). The model names one only when the label plainly is that thing;
// a name not in this list is dropped and the page shows the kind's own icon. Interface marks (link, pin, clock…) are left out.
export const GLYPHS = "video eye glasses medal car gauge briefcase bear mic bow mountain coffee skate code search chart book flask chip globe package bulb screen agent chat image cube gamepad shield heart leaf coin rocket cap pen camera bowl plane paw note people shoe racket dice film football bike guitar chess ski climb piano dance basketball dumbbell wave swim brush paddle brick capricorn".split(" ");
const GLYPH_SET = new Set(GLYPHS);
// what a name draws where the word alone does not say it (component's drawings, 11-28)
const GLYPH_SHOWS = "dice = board games, cards, poker, mahjong; paw = pets; bowl = food, cooking; note = music, singing; mic = talks, podcasts, singing; guitar = guitar, a band; wave = surfing, sailing, diving; brick = lego, crafts; climb = climbing, bouldering; film = film, anime; paddle = ping-pong; racket = tennis, badminton, squash; shoe = running; bow = archery; skate = skating; bear = wildlife; mountain = hiking, mountains; leaf = nature, plants; capricorn = astrology"; 
const GLYPH_RULE = ` Each badge may also carry "g": one picture name from this list, only when the label plainly is that thing (a sport, an instrument, an object, a field whose picture is obvious: "Tennis" → racket, "Rust" → code, "Chips & HW" → chip); leave "g" out when no name plainly fits, never pick a near one. Names: ${GLYPHS.join(" ")}. What the less obvious ones show: ${GLYPH_SHOWS}.`;
const LANG = (zh) => zh ? zh === "hant" ? "Traditional Chinese (繁體中文)" : "Simplified Chinese (简体中文)" : "English";

export const CARD_DATA_SYS = (kind, zh, viewerKnown) => `You write one person's card in a people search, for the person who asked (the viewer). Output ONLY JSON:
{"verdict": "...", "points": ["...", "..."], "badges": [{"k": "...", "label": "...", "g": "..."}], "written": true}
Write "verdict" first and commit to it.
- verdict: what happens when the two of you meet: a line that ties you to this person, implicit, curious, a little like fate; fun is fine. Built from one of their own details (a sport, a project, a habit), never a frame that would fit anyone, and never a plain fact about them alone (bad: "Wearable pressure-map gloves for both hands.", "Dinner plans with a robot brain attached."; good: "Dinner, then a badminton rematch.", "Your grasp tests, their fingertips.", "Two halves of the same company."). At most 40 characters in English (count them), at most 18 in Chinese. Not a description of this person, never opening with "Someone", not a summary, not "A × B", no names. Liked examples: "Two halves of the same company.", "Your robots have 200 worlds left to visit.", "The adversary you might want to hire."${kind === "play" ? ` For this kind of ask: "Will trade robot talk for a good croissant.", "Bring a controller."` : ""}
- points: 2 or 3 plain sentences, read by the viewer: the viewer is always "you" (你), never their name. Never refer to the request or the question at all, in any form (no "You asked for…", "You're looking for…", "Your question about … lands on…", "Your world-model question…"): they just asked it; start from the work itself. ${viewerKnown ? "The first leads straight with the concrete collision between what you work on and what this person does" : "The viewer is not known: the first leads straight with what in this person's work or life meets the request; never guess who you are"}${kind === "play" ? ", turned toward the evening (what you two would talk or argue about over dinner, a drink, a game)" : ""}. Then one human detail from this person's own material. This person: full name once, then their first name; never he, she, his, her, him, hers, they or 他, 她, in the points or the verdict (the user's rule). No tags or badges inside the points.
- badges: 3 or 4 short labels from this person's material: ${kind === "play" ? 'two or three with k "taste" or "interest" (food, drinks, games, sport, places they like), and one "work" (what they do)' : 'two with k "work", "stack" or "skill" (what they do, build with, are good at), one "seek" (what they say they are looking for) when their material says it, and one "interest" or "taste" (a life interest) when their material shows one'}. Each label at most 18 characters, abbreviated ("Embodied RL", not "Reinforcement learning for embodied agents"). "interest" and "taste" are life interests only (games they play, sport, food, music, places), never a research topic (not "Nash equilibria", "Mechanism design"); when the material shows none, give fewer badges rather than relabel work as an interest.${GLYPH_RULE}
- Everything from the material given, nothing invented. If the material cannot carry a card, "written": false and empty fields.
- Language: every word in ${LANG(zh)}.`;

// The card about the other person only (11-27, the user on a staging card: "下面那三个点，文字太长了。标题里莫名其妙有很多
// “Your Agent”…虽然这个图是给发起的人看的，但里面不应该出现他的代词和对他的描述，只应该保留对那个对象（对方）的描述，只是在关联性上
// 让他感觉到是做了这个关联。太啰嗦了，还不如最早的 AIE 版本。"). The viewer only steers which of this person's things come first.
// Not used by the live path yet: the eval (/admin/card-eval) puts it beside the current card and the AIE points first.
export const CARD_OTHER_SYS = (kind, zh, viewerKnown, v2 = false) => `You write one person's card in a people search. The card is shown to the person who asked (the viewer), and it is about this person only. Output ONLY JSON:
{"verdict": "...", "points": ["...", "...", "...", "..."], "badges": [{"k": "...", "label": "...", "g": "..."}], "written": true}
- Nothing about the viewer anywhere on the card: never "you", "your", "both", "together", 你, 您, 你们, never the viewer's name, company, product, work or plans. ${viewerKnown ? "THE VIEWER below is only for choosing which of this person's things go first: the ones that bear most on what the viewer works on and asked for. The viewer reads the card and feels the link; the card never states it." : "Choose this person's things that bear most on the request."}
- verdict: the card's headline: the one thing about this person that meets the request, written the way The Economist or The Information write headlines: concrete, no filler, no full stop, and short enough for two lines on the card: at most 40 characters in English (about 6 words, spaces count) or 16 Chinese characters (an English term inside counts by its letters); write it, count it, and cut it before answering. No names, no pronouns, not "A × B", never a slogan that would fit anyone.
- points: exactly 4 points about this person (the user, 11-27: "我感觉你可以放四点啊，你这个长高度好像还行吧"), one idea each, a complete statement with no subject (state the thing itself: "FutureSim：按天回放 2026 年新闻，测预测型 agent", "Runs a weekly reading group on agent evals"), each at most two lines on a phone: 16 to 26 Chinese characters or 10 to 15 English words (the opened card holds four points of two lines; a third line cuts the last point off, 11-27). The first three: their work that bears most on the request, most relevant first, concrete (a system, a result, a number with its condition), each a different thing. The fourth is REQUIRED and never empty, whatever was asked, because a person is being recommended (the user, 11-27: "最后这个点…还是得要有吧，毕竟是推荐一个人"): who they are beyond the work, from the Character file's BEYOND RESEARCH or their own words (a hobby, a taste, a place they love, what they care about or joke about), or, when it shows none, how they come across from their VOICE (说话直接，爱用冷笑话). Never invented.${v2 ? POINTS_RULE : ""}
- What their own material states about themselves (where they grew up or come from, years in a country, a visa, their faith) may be said as they state it; origin, nationality, ethnicity, religion and body are never inferred or guessed from a name, an affiliation or looks, and never used to judge, praise or criticise anyone; a search may ask for them like any interest or place (people from Korea, who grew up in Sichuan) and is answered from what people state (the user, 11-28).
- Never refer to the request or the question. Never he, she, his, her, they, 他, 她, 它, TA, nor the person's name in the points (the card shows the name).
- badges: 3 or 4 short labels from this person's material: ${kind === "play" ? 'two or three with k "taste" or "interest", and one "work"' : 'two with k "work", "stack" or "skill", one "seek" when their material says what they look for, and one "interest" or "taste" (a life interest) when their material shows one'}. Each at most 18 characters; "interest" and "taste" are life interests only, never a research topic.${GLYPH_RULE}
- Everything from the material given, nothing invented. If the material cannot carry a card, "written": false and empty fields.
- Language: every word in ${LANG(zh)}.`;
// the four points against each other and how specific the work ones are (11-28, the user on the point-4 report: "有人的信息就写人，
// 没有就写工作，没啥问题，但四个点尽量不要重复。对技术的描述要具体"). v2 of CARD_OTHER_SYS: the eval's "fix" column until the user says go.
export const POINTS_RULE = ` The four points never repeat each other: each says a different thing (another system, result, role or trait), none restates an earlier point in other words, and two facts about one project go in one point; the headline may sum up the first point. A point on their work is specific: the system, method or dataset by its name, what it does, and a result or number with its condition when the material gives one; never a line that would fit many people in the field ("works on LLM agents", "专注大模型研究"). When the material shows nothing about them outside work, not even how they talk, the fourth is one more work point, a different thing from the first three.`;
// (11-28 eval round 1: counting a first point that sums up the headline as a repeat had the repair drop the work the card
// was about: MemCoRe, METIS, Auto-Dreamer on 4 of 22 cards. The user asked that the four points not repeat each other.)
// a model reads the card and names the points that repeat or say nothing specific (no word lists: what counts as the same
// thing or as vague is a judgement); one repair is asked with what it found
export const POINTS_CHECK_SYS = `A people-search card about one person: a headline and up to four points. Output ONLY JSON {"repeats": [{"n": 2, "why": "..."}], "vague": [{"n": 3, "why": "..."}]}, empty lists when nothing is wrong:
- repeats: each point (numbered from 1) that says the same thing as an earlier point, in other words: the same system, result, role or trait again. The headline is not a point: a first point on what the headline names is not a repeat. Different facts about different things are not repeats; "why" names the earlier point it repeats.
- vague: each point about their work that names no system, method, dataset or result and would fit many people in the field ("works on LLM agents", "专注多模态研究"); a point that names the thing and what it does is specific even without a number. A point about who they are outside work is never vague here; "why" says what is missing.`;
export const POINTS_CHECK_SHAPE = shape({ repeats: [{ n: "int", why: "string" }], vague: [{ n: "int", why: "string" }] });
// what the check found, as {repeats, vague, fix}: fix is "" when nothing, else the repair instruction
export async function pointsProblem(ask, j, zh) {
  const pts = (Array.isArray(j?.points) ? j.points : []).map((t) => String(t || "").trim()).filter(Boolean);
  if (!pts.length) return { repeats: [], vague: [], fix: "" };
  const r = await ask(`Headline: ${String(j?.verdict || "").trim() || "(none)"}\n${pts.map((t, i) => `${i + 1}. ${t}`).join("\n")}`).catch(() => null);
  const ok = (x) => (Array.isArray(x) ? x : []).filter((v) => Number.isInteger(v?.n) && v.n >= 1 && v.n <= pts.length);
  const repeats = ok(r?.repeats), vague = ok(r?.vague);
  const fix = [repeats.length && `these points repeat: ${repeats.map((v) => `${v.n} "${pts[v.n - 1].slice(0, 80)}" (${String(v.why).slice(0, 100)})`).join("; ")}; fold what each adds into the earlier point it repeats, and use the freed point for a different thing from their material that bears on the request; the earlier points stay, the first one above all`,
    vague.length && `these points are not specific: ${vague.map((v) => `${v.n} "${pts[v.n - 1].slice(0, 80)}" (${String(v.why).slice(0, 100)})`).join("; ")}; name the system, method or result and what it does, from their material`].filter(Boolean).join("; ");
  return { repeats, vague, fix: fix ? `${fix} (keep 4 points, ${zh ? "16-26 Chinese characters" : "10-15 words"} each, nothing invented)` : "" };
}
// everything one repair of a card about the other person should fix: the card checks (the verdict with its reason, points'
// pronouns, names, badges) and the other-person checks (words to the reader, long points, the person point)
export function cardIssues(j, name, kind, zh) {
  if (!j) return [];
  const c = cleanCard(j, kind) || { verdict: "", points: Array.isArray(j.points) ? j.points.map(String) : [], badges: j.badges || [] };
  return [...cardProblems(c, j, name, kind, { other: true }), ...otherProblems(j, zh).filter((x) => !/^the verdict/.test(x))];
}
// the deck's headlines against each other, about each person only: no two share a frame
export const DECK_OTHER_SYS = (zh) => `You edit the headlines on a set of person cards shown together. Each headline is about that person only: the one thing about them that meets the request, concrete, like an Economist headline, at most 40 characters in English (spaces count) or 16 Chinese characters, no names, no pronouns, and never anything about the reader (no "you", "your", 你). Rewrite any headline that is blank, generic, over the length, or shares a frame or opening words with another one in the set; keep the others exactly. Output ONLY JSON {"verdicts": [{"handle": "...", "verdict": "..."}]} with every handle. Language: ${LANG(zh)}.`;
// what a card about the other person still gets wrong, for one repair (output checks, not intent): words about the reader,
// a headline missing or over the page's two lines (it was dropped then, and the card showed only name and affiliation),
// points too long
export function otherProblems(j, zh) {
  const out = [], all = [String(j?.verdict || ""), ...(Array.isArray(j?.points) ? j.points : []).map(String)];
  const you = all.filter((t) => /\b(you|your|yours|yourself)\b/i.test(t) || /[你您]/.test(t));
  if (you.length) out.push(`these speak to or about the reader; say only what this person does: ${you.map((t) => `"${t.slice(0, 100)}"`).join(" ")}`);
  if (!fitVerdict(j?.verdict)) { const v = String(j?.verdict || "").trim(); out.push(v ? `the verdict "${v.slice(0, 80)}" has ${[...v].length} characters and the card holds ${zh ? 20 : 44}: write a shorter one, at most ${zh ? 16 : 40}` : "the verdict is missing"); }
  const pts = (Array.isArray(j?.points) ? j.points : []).map((t) => String(t || "").trim()).filter(Boolean);
  const long = pts.filter((t) => zh ? [...t].length > 30 : t.split(/\s+/).length > 17);
  if (long.length) out.push(`these points run past two lines on the card, cut each to ${zh ? "16-26 Chinese characters" : "10-15 words"}: ${long.map((t) => `"${t.slice(0, 80)}" (${zh ? [...t].length + " characters" : t.split(/\s+/).length + " words"})`).join(" ")}`);
  // the person point is never left out (the user, 11-27: "完全没有体现出人物兴趣的点…还是得要有吧，毕竟是推荐一个人")
  if (pts.length < 4) out.push(`${pts.length} points: write 4, the last one who this person is beyond the work (a hobby, a taste, what they care about, or how they come across), from their own material`);
  return out;
}

// the answer, held to the page's limits: never cut mid-word, never a pronoun-led point, never over the counts
export function cleanCard(j, kind) {
  if (!j || j.written === false) return null;
  const verdict = String(j.verdict || "").trim().replace(/\s+/g, " ");
  // (four on the card about the other person: three on their work, one on who they are; 11-27)
  const points = (Array.isArray(j.points) ? j.points : []).map((p) => String(p || "").trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, 4);
  // groups and how many of each a card holds: work 2 + seek 1 + life 1; play life 3 + work 1
  const group = (k) => ["work", "stack", "skill"].includes(k) ? "do" : k === "seek" ? "seek" : ["taste", "interest"].includes(k) ? "life" : "";
  const cap = kind === "play" ? { life: 3, do: 1, seek: 0 } : { do: 2, seek: 1, life: 1 }, per = {};
  const badges = (Array.isArray(j.badges) ? j.badges : []).map((b) => ({ k: String(b?.k || "").toLowerCase().replace(/[^a-z]/g, ""), label: String(b?.label || "").trim(), ...GLYPH_SET.has(String(b?.g || "").toLowerCase().trim()) ? { g: String(b.g).toLowerCase().trim() } : {} }))
    .filter((b) => group(b.k) && b.label && [...b.label].length <= 18 && (per[group(b.k)] = (per[group(b.k)] || 0) + 1) <= cap[group(b.k)]).slice(0, 4);
  if (points.length < 2) return null;
  // a verdict over the page's two lines is left out, not cut (the card stays): 44 characters, 20 for Chinese
  return { verdict: fitVerdict(verdict), points, badges };
}

// work or play: what kind of ask this is, judged by a model (never a word list), once per turn; work when unsure
export async function cardKind(llm, query, ms = 6e3) {
  const t = await Promise.race([llm(query), new Promise((r) => setTimeout(() => r(""), ms))]).catch(() => "");
  return /\bplay\b/i.test(String(t)) ? "play" : "work";
}
export const KIND_SHAPE = shape({ kind: "work|play" });

// what is wrong with a written card, for one repair pass (output checks, not intent): a pronoun for the person, the
// request echoed, no verdict
export const PRONOUN = /\b(he|she|him|his|her|hers|himself|herself)\b/i;
export function cardProblems(c, j, name = "", kind = "work", o = {}) {
  const out = [], pts = c?.points || [];
  const withPron = pts.filter((t) => PRONOUN.test(t) || /[他她它]/.test(t));
  if (withPron.length) out.push(o.other ? `these points use a pronoun for the person: drop the subject and state the thing itself (no pronoun, no name): ${withPron.map((t) => `"${t.slice(0, 120)}"`).join(" ")}` : `these points use a pronoun for the person, use their first name instead: ${withPron.map((t) => `"${t.slice(0, 120)}"`).join(" ")}`);
  // A verdict the page cannot show (fitVerdict) was dropped, and the card showed only name and affiliation (11-27 walk
  // and recheck: 5 of 9 blank). It goes back once, told why: most were short but said 他, and the repair told them to
  // use the first name, which a verdict may not hold either, so they came back the same; the long ones get their count.
  if (c && (!c.verdict || PRONOUN.test(c.verdict) || /[他她它]/.test(c.verdict))) {
    const v = String(c.verdict || j?.verdict || "").trim(), zh = /[\u3400-\u9fff]/.test(v);
    out.push(!v ? "the verdict is missing: write one of at most 40 characters in English or 16 in Chinese"
      : PRONOUN.test(v) || /[他她它]/.test(v) ? `the verdict "${v.slice(0, 80)}" names the person with a pronoun; a verdict holds no word for the person at all (no pronoun, no name): make their work or their detail the subject`
      : /^someone\b/i.test(v) ? `the verdict "${v.slice(0, 80)}" opens with "Someone": make their work or their detail the subject`
      : `the verdict "${v.slice(0, 80)}" has ${[...v].length} characters and the card holds ${zh ? 20 : 44}: write a shorter one, at most ${zh ? 16 : 40} characters (count them)`);
  }
  const full = String(name || "").trim();
  if (full.includes(" ") && pts.join(" ").split(full).length - 1 > 1) out.push(`the full name "${full}" appears more than once: full name once, then "${full.split(/\s+/)[0]}"`);
  if (/\b([A-Z][a-z]+) \1\b/.test(pts.join(" "))) out.push("a name is doubled (\"Yixuan Yixuan\"): write it once");
  if (kind !== "play" && (c?.badges || []).length < 3) out.push("fewer than 3 badges: add labels from their material (work: what they do / build with / are good at, what they seek, a life interest)");
  // (the opening refers back to the request: "You asked…", "Your question about X lands on…", "你问的…")
  const p0 = String(c?.points?.[0] || "");
  if (!o.other && /^(you|your)\b[^.;:]{0,60}?\b(ask|asked|asking|question|request|search|looking|want|wanted)\b/i.test(p0) || /^你[^。；]{0,12}?(问|找|想要|提到)/.test(p0)) out.push("the first point refers back to the request: drop that and lead with the collision itself");
  return out;
}

// one deck at a time: verdicts that share a frame are rewritten against each other, so no two cards say the same
// thing in other words; blank ones get one. In: [{handle, name, verdict, detail}]; out: {handle: verdict}
export const DECK_SYS = (zh) => `You edit the one-line verdicts, and the opening sentence, on a set of person cards shown together. Openings, like verdicts, must not share a template (not "Your work on X meets Y's …" again and again, not the same fact about the viewer in each); rewrite an opening only to vary its shape, keeping every fact in it and adding none; never add a claim about the viewer. Return "opening" for each handle (the first sentence, rewritten or as it was). No two may share a template: not the same opening words, not the same shape ("Your X, their Y" more than once is a shared template). Each verdict says what happens when the viewer ("you") and that person meet, ties the two together, specific to that person and built from their own detail; never a plain fact about the person alone, at most 40 characters (18 in Chinese), no names, no pronouns (he/she/his/her), never opening with "Someone". Rewrite any verdict that is blank, generic, a plain fact about the person, or shares a frame or wording with another one in the set (e.g. several starting "Dinner plans…"); keep the ones that are already specific. Output ONLY JSON {"verdicts": [{"handle": "...", "verdict": "...", "opening": "..."}]} with every handle. Language: ${LANG(zh)}.`;
export const DECK_SHAPE = shape({ verdicts: [{ handle: "string", verdict: "string", "opening?": "string" }] });
export function fitVerdict(v) {
  const t = String(v || "").trim().replace(/\s+/g, " "), n = [...t].length, cjk = /[\u3400-\u9fff]/.test(t);
  return t && n <= (cjk ? 20 : 44) && !/^someone\b/i.test(t) && !PRONOUN.test(t) && !/[他她它]/.test(t) ? t : "";
}
// a pronoun the repair left in a point becomes the first name (English only; Chinese is left to the repair)
export function unPronoun(t, first) {
  if (!first) return t;
  return String(t).replace(/\b(he|she)\b/gi, first).replace(/\b(him|himself|herself)\b/gi, first).replace(/\b(his|hers)\b/gi, `${first}'s`).replace(/\bher\b(?=\s+[a-z])/gi, `${first}'s`).replace(/\bher\b/gi, first);
}
export const KIND_SYS = 'Is this request about work (finding collaborators, hires, research, investors) or play (food, drinks, games, an evening out, a run)? Answer one word: work or play.';

// ---- two-stage cards (CARDS_FLASH, 11-25, the user: "这个词感觉是deepseek flash碰撞出大家相关上下文后，sonnet只是最后
// 生成卡片词吧"): a fast model finds, per person, what connects the viewer and them, as facts with their source; one
// Sonnet call then writes every card of the deck together from those facts, so the verdicts are distinct by design.
export const FLASH_MODEL = "deepseek/deepseek-v4.1-flash";
export const COLLIDE_SYS = (viewerKnown) => `You read one person's material for a people search and find what connects them to the viewer${viewerKnown ? "" : " (the viewer is not known: what connects them to the request)"}. Facts only, each from the material given, with where it came from; nothing invented, nothing guessed. Output ONLY JSON:
{"links": [{"you": "...", "them": "...", "source": "..."}], "hook": {"fact": "...", "source": "..."} | null, "doing": ["..."], "seek": "..." | null, "life": ["..."]}
- links: 1–3 concrete overlaps. "them" is a fact from this person's material; "you" is ${viewerKnown ? "what the viewer's own card (given as THE VIEWER) says that meets it, quoted closely, or \"\" when the viewer's card says nothing about it" : "what the request asks that meets it"}. Never move a fact of this person onto the viewer: their school, city, project or method is theirs, never "you" or "both" unless THE VIEWER says the same. Specific, with names of papers and systems.
- hook: one human detail from their own material (a sport, a game, a habit, where they grew up, a side project; only as they state it, never guessed); null if there is none.
- doing: up to 4 short labels for what they do, build with or are good at (≤18 characters each, abbreviated).
- seek: what they say they are looking for, in ≤18 characters, or null.
- life: up to 3 life interests (games they play, sport, food, music), never a research topic, a school, a degree, a city or where they grew up; [] if none.
- source: the label of the material the fact is from (e.g. "Their own bot's answer", "Character file", "From their own material").`;
export const COLLIDE_SHAPE = shape({ links: [{ you: "string", them: "string", source: "string" }], "hook?": { fact: "string", source: "string" }, doing: ["string"], "seek?": "string", life: ["string"] });

export const WRITE_SYS = (kind, zh, viewerKnown) => `You write the person cards of one people search, all of them together, for the person who asked (the viewer, always "you"). For each person you get the facts found about them; write only from those facts. Output ONLY JSON {"cards": [{"handle": "...", "verdict": "...", "points": ["...", "..."], "badges": [{"k": "...", "label": "...", "g": "..."}]}]} with every handle, in the order given.
- verdict: what happens when the two of you meet: a line that ties you to this person, implicit, curious, a little like fate; fun is fine. Built from their own hook or link, never a frame that fits anyone, never a plain fact about them alone, and no two verdicts in the set share a frame or wording. At most 40 characters in English, 18 in Chinese. No names, no pronouns, never opening with "Someone". Good: "Dinner, then a badminton rematch.", "Your grasp tests, their fingertips.", "Two halves of the same company."
- About you (the viewer), say only what THE VIEWER below says; never give you their school, city, project or method, never write "both of you" unless THE VIEWER says it too. When a link's "you" side is empty, that point is about them alone: do not mention you in it at all, and no hedges ("which may matter to you"). Mention your side only where a link gives it, and not in every card: the same fact about you repeated card after card reads as a template.
- points: 2 or 3 plain sentences. ${kind === "play" ? "The first point is their hook (the hobby or life detail that meets this ask: what the two of you would do together), never their research; the work may come second, briefly; no stock phrases (\"over dinner\", \"argue\")." : viewerKnown ? "The first leads with the most specific thing about them that meets this ask (a paper, a system, a result), opening with them, not with you; then their hook when there is one." : "The viewer is not known: the first leads straight with what in their work or life meets the request; never guess who you are; then their hook when there is one."} Never refer to the request or the question in any form ("You asked…", "Your question about…"). The person: full name once, then the first name (the given name shown, never the surname); never he, she, his, her, him, hers, they, 他, 她; build the sentences so none is needed rather than repeating the name twice in one sentence.
- badges: from the person's doing / seek / life labels as given: ${kind === "play" ? 'up to three k "taste" or "interest" from life, and at most one k "work" from doing; when life is empty, only that one, never work labels relabelled' : 'two from doing (k "work", "stack" or "skill"), one k "seek" from seek when given, one k "interest" from life when given'}. Labels as given (≤18 characters); drop any that is a place, a school, a degree or where they grew up ("Grew up in Dhaka", "Exchanged at EPFL", "PhD at NTU"), even if given; fewer when fewer remain.${GLYPH_RULE}
- Language: every word in ${LANG(zh)}.`;
export const WRITE_SHAPE = shape({ cards: [{ handle: "string", verdict: "string", points: ["string"], badges: [{ k: "work|seek|taste|stack|skill|interest", label: "string", "g?": "string" }] }] });

// one person's card from their facts (Sonnet, small input), written while the others are written in parallel
export const WRITE_ONE_SYS = (kind, zh, viewerKnown) => WRITE_SYS(kind, zh, viewerKnown)
  .replace("You write the person cards of one people search, all of them together,", "You write one person's card in a people search,")
  .replace('Output ONLY JSON {"cards": [{"handle": "...", "verdict": "...", "points": ["...", "..."], "badges": [{"k": "...", "label": "...", "g": "..."}]}]} with every handle, in the order given.', 'Output ONLY JSON {"verdict": "...", "points": ["...", "..."], "badges": [{"k": "...", "label": "...", "g": "..."}], "written": true}.')
  .replace(", and no two verdicts in the set share a frame or wording", "");

// the facts as the writer reads them: one block per person, sources kept, nothing longer than it needs
export function factsBlock(p, f) {
  const links = (f?.links || []).slice(0, 3).map((l) => `- link: them: ${String(l.them || l.fact || "").slice(0, 220)}${l.you ? ` | you: ${String(l.you).slice(0, 160)}` : " | you: (nothing in your card)"} (${String(l.source || "").slice(0, 40)})`);
  const hook = f?.hook?.fact ? [`- hook: ${String(f.hook.fact).slice(0, 200)} (${String(f.hook.source || "").slice(0, 40)})`] : [];
  const labels = [`- doing: ${(f?.doing || []).slice(0, 4).join(" | ") || "-"}`, `- seek: ${f?.seek || "-"}`, `- life: ${(f?.life || []).slice(0, 3).join(" | ") || "-"}`];
  const given = /[\u3400-\u9fff]/.test(p.name || "") ? p.name : String(p.name || "").trim().split(/\s+/)[0];
  return [`## ${p.handle} · ${p.name}${p.aff ? `, ${p.aff}` : ""} (first name: ${given})`, ...links, ...hook, ...labels].join("\n");
}

// every claim about the viewer must be in the viewer's own card (main, 11-26: cards said "both at NTU Singapore",
// "you build human-preference arenas", copied from the other person). A fast model reads the points that speak of
// you and lists what the viewer's card does not support; the card then goes to the fix pass with those named
export const YOU_CHECK_SYS = 'You check a person card written to a viewer ("you"). Given THE VIEWER (their own card, all that is known about them) and the card\'s sentences, list every claim about the viewer (you, your, both of you, you two) that THE VIEWER does not state or directly imply: a school, place, project, method, topic or habit given to the viewer without support. Claims about the other person are not yours to check. Output ONLY JSON {"unsupported": ["the claim, quoted"]}; [] when all are supported.';
export const YOU_CHECK_SHAPE = shape({ unsupported: ["string"] });
export const speaksOfYou = (points) => (points || []).some((t) => /\b(you|your|yours|both)\b/i.test(t) || /你|你们|两位|俩/.test(t));

// Point 4 is the person (11-28, the user's 11-27 rule "最后这个点…还是得要有吧，毕竟是推荐一个人"): on 6 of 6 staging cards
// the writer put work there, while the character file of several held something about them outside work (a motto, a
// game, a blog). A model reads the last point beside their own non-work material and says whether it is
// about the person and what the material states of them outside work; the card is repaired once with that detail.
// When the material states nothing outside work, the card stays as written: nothing is made up for the slot.
export const PERSON_CHECK_SYS = `A people-search card shows one person. Its last point must say who they are outside their work. Below are that point and the person's own material about life outside work (notes on them beyond research, how they sound, their own words). Output ONLY JSON {"about_person": true|false, "detail": "..."}:
- about_person: true when the point is about them as a person outside work (a hobby, a game, a sport, music, food, a place they love, live in or grew up in, a habit, a motto, what they care about or joke about, how they talk or come across); false when it is about research, papers, systems, tools, results, jobs, internships, teaching, education, titles, affiliations or career steps.
- detail: the most specific thing about them outside work that the material actually states, in its own words (a short quote or close paraphrase); "" when the material states nothing outside work ("nothing shown" counts as nothing). Never guess or infer (nothing from a name, an affiliation or looks).`;
export const PERSON_CHECK_SHAPE = shape({ about_person: "boolean", detail: "string" });
// their own non-work material from a character file (its BEYOND RESEARCH and VOICE sections) and the personal line made ahead
export function lifeMaterial(ch) {
  const t = String(ch?.text || ""), sec = (k) => ((t.match(new RegExp(`${k}:?([\\s\\S]*?)(\\n[A-Z_ ]{4,}:|$)`)) || [])[1] || "").trim();
  return [sec("BEYOND RESEARCH") && `Beyond research: ${sec("BEYOND RESEARCH")}`, sec("VOICE") && `How they sound: ${sec("VOICE")}`, ch?.personal?.evidence && `Their own words: ${ch.personal.evidence}`].filter(Boolean).join("\n").slice(0, 2500);
}
// "" when the last point is fine (about the person, or nothing outside work to say); else the repair instruction.
// more: the material the card was written from, read when there is no character file (9 of 22 eval cards had none,
// and one of them had blog posts on its CV that the check never saw)
export async function personPointProblem(ask, points, ch, zh, more = "") {
  const last = String((points || [])[3] || "").trim(), life = lifeMaterial(ch) || (String(more || "").trim() ? `Their profile material (only what is about them outside work counts):\n${String(more).slice(0, 2500)}` : "");
  if (!life) return "";
  const r = await ask(`Last point: ${last || "(none)"}\n\n${life}`).catch(() => null);
  if (!r || r.about_person === true || !String(r.detail || "").trim()) return "";
  return `the last point${last ? ` "${last.slice(0, 100)}"` : ""} is about their work, not the person: make point 4 who they are outside work, from their own material: "${String(r.detail).slice(0, 200)}" (no subject, ${zh ? "16-26 Chinese characters" : "10-15 words"})`;
}
