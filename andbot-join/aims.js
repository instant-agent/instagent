// What a person wants this time and what they are into (10-31), asked openly in the chat and said in their own words.
// Each message is turned into changes to their list: new items, a qualifier on one ("only if asked"), an item dropped.
// Every item keeps the words it came from. The relay's bot writes the reply; this only keeps the list.
// no cap on how many (11-01): a person keeps as many as they say
export const MAX_AIMS = Infinity;
// the text model for andbot-join (11-03): OpenRouter refuses Anthropic models for this account, so DeepSeek V4.1 Flash
export const TEXT = "deepseek/deepseek-v4.1-flash";
const MODEL = TEXT;

const KIND = { intent: "想达成", interest: "兴趣", taste: "口味" };
// settings said in the chat (30-user test, 11-02): how to be contacted, how often to hear, when the digest comes, whether
// to reach out. They go to the review page's settings, never into the list ("联系方式只用邮箱" is not a goal)
export const SETTINGS = { notify: ["now", "digest"], when: ["hour", "count", "breaks"], reach: ["active", "quiet"], contact: ["email", "phone", "wechat", "chat"] };
const ROLE = { speaker: "这次活动的讲者", organizer: "这次活动的组织者", participant: "参会者" };
const ASK = (list, text, zh, who = {}, asked = "") => `一个人在加入一次活动的社交网络，被开放地问到：这次想达成什么、对什么感兴趣、平时喜欢吃喝玩什么。TA 用自己的话回答，可能很随意，也可能是在改之前说的。
${who.name || who.role ? `\nTA 是谁：${[who.name, ROLE[who.role]].filter(Boolean).join("，")}\n` : ""}
现在 TA 的清单（可能是空的）：
${list.length ? list.map((x) => `- id=${x.id} [${KIND[x.k] || "兴趣"}] ${x.t}${x.note ? `（${x.note}）` : ""}　原话「${x.q}」`).join("\n") : "（空）"}

${asked ? `我们刚问 TA 的是：
「${asked}」

` : ""}TA 刚说${asked ? "（是在回答上面这句）" : ""}：
「${text}」

把这句话变成对清单的修改：
- add：新的一条。k 是 intent（这次想达成的：想认识谁、找什么人或资源、想聊什么、想学什么）、interest（感兴趣的领域、话题）或 taste（口味和玩法：爱吃爱喝的、爱玩的游戏和运动、生活里的小偏好）。t 是写在标签上的一句短话：按这一条是 intent、interest 还是 taste 重新写，别人扫一眼就懂、搜得到，不超过 16 个字（英文不超过 8 个词）。不照抄口语：去掉“我觉得”“我还是想看一看”“吧”“回头再聊”这类口头语和铺垫；intent 写成要做的事（“认识做 agent memory 的人”“了解大家怎么用最新模型”），interest 写成领域或话题（“硅谷 creator 生态”），taste 写成具体的偏好（“喜欢把事做成的人”）。意思和 TA 说的一样，不添加 TA 没说的。q 是 TA 原话里对应的那一段，逐字照抄。
- 一段话里列了几件事（用“·”“•”、顿号、分号、换行或“还有”分开），每件各出一条，各自的 q 只引那一件。
- edit：改已有的一条（用 id）。TA 给某条加了限定（比如“别主动提”“对上了再说”“只在会场”），写进 note，用 TA 的意思写成很短的话。限定的意思通常是：对方的意图和这条有交集、有共同目标时才说，写成“有交集才说”这类；TA 改了内容就给新的 t 和 q。
- remove：TA 说不要了、说错了的那条（用 id）。
- set：TA 说的是设置，不是目标：怎么联系 TA（contact：email 邮箱 / phone 电话 / wechat 微信 / chat 就在这个聊天里）、有人找时马上告诉还是攒着一起推（notify：now / digest）、攒着的什么时候推（when，可多个：hour 每小时 / count 攒满几条 / breaks 茶歇饭点等间隙；说了 when 就是 digest）、主动去找人还是等别人来找（reach：active / quiet）。只填 TA 说到的字段，q 照抄原话。对不上这几项的设置（比如“一天只推两三个人”）就不写，也不要 add。
先看 TA 是谁，再读 TA 的话：投资人说“看 X”“关注 X”“投 X”，是 TA 投的方向，就写这个方向（“投资 X”），不要写成“寻找投资机会”“找创业者”这类 TA 没说的目标；TA 自己说要融资、找钱，才是找投资。
这些不是目标，不 add：
- 设置和偏好（联系方式、推送节奏、一天见几个人、什么时候汇总）：对得上的写成 set，对不上的不写。
- 提问：问这个服务能做什么、对我有什么用、怎么用、建好了没有、有没有某个功能。用提问的方式说要找人（“有人能帮我做评测吗”）才算目标。
- 打招呼、道谢、说“就这些”、说别的。
同一段原话只出一条：一句话里确实有几件不同的事才拆，每条的 q 是各自那一段，互不重叠；不要把同一件事换个说法写成两条（比如一条兴趣、一条意图引的是同一句）。
和这几类都无关的话，ops 为空。
怎么接收消息（马上推、汇总、茶歇时给）、愿意留哪些联系方式，是设置，不是想达成的事，写成 set 或不写，不 add。
只依据 TA 说的，不要猜，不要补充常识。
只输出 JSON：{"ops":[{"op":"add","k":"intent","t":"","q":""},{"op":"edit","id":"","t":"","q":"","note":""},{"op":"remove","id":""},{"op":"set","contact":"","notify":"","when":[],"reach":"","q":""}]}
${zh ? "t 和 note 用中文写，除非 TA 说的是英文。" : "Write t and note in English unless they wrote in another language."}`;

const parse = (s) => { const t = String(s || "").replace(/^```(?:json)?|```$/gm, "").trim(), a = t.indexOf("{"), b = t.lastIndexOf("}"); try { return a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null; } catch (e) { return null; } };
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
// an item's short line: 40 characters of Chinese, about as many words' worth of English (10-31: "enterpris"). A longer
// one is cut where a clause ends, never mid-way (round 6, 11-03: "做 and.bot：给技术会议搭 agent 网络，每人有自己的 agent 替",
// the rest of the sentence gone), at the last space in English, and kept whole (to twice the length) when no clause ends
// in reach. The words it came from (q) stay whole either way.
const CLAUSE_END = /[，,；;。！!？?：:、）)]|\.(?=\s|$)/g;
export const line = (s) => {
  const t = clip(s, 400), zh = /[㐀-鿿]/.test(t), n = zh ? 40 : 100;
  if (t.length <= n) return t;
  const ends = (upto) => [...t.slice(0, upto + 1).matchAll(CLAUSE_END)].map((m) => m.index).filter((i) => i >= n * 0.4);
  const near = ends(n), far = ends(2 * n);
  if (near.length) return t.slice(0, near[near.length - 1]).replace(/[\s（(]+$/, "").trim();
  if (!zh) { const sp = t.slice(0, n + 1).lastIndexOf(" "); if (sp >= n * 0.4) return t.slice(0, sp).replace(/[,;:\s]+$/, ""); }
  return (far.length ? t.slice(0, far[0]) : t.slice(0, 2 * n)).trim();
};

// a question about the service itself is not a goal (30-user test, 11-02: "what can this do for me?" became "exploring
// what value this can offer me"); a question that asks for people ("有人能帮我做评测吗") still goes to the model
const ABOUT_US = [
  /^(?:(?:so|ok|okay|hi|hey|hello)[,!. ]+)?(?:what (?:can|does|could|will|would) (?:this|it|you|and\.?bot)(?: thing| app| bot)? (?:do|offer)(?: for (?:me|us))?|what(?:'s| is) (?:this|it|and\.?bot)(?: for| about)?|how (?:does|do|can) (?:this|it|you) (?:work|help(?: me| us)?)|how do i use (?:this|it)|what(?:'s| is) in it for me|why should i (?:use|join) (?:this|it)|is (?:it|my bot|my agent) (?:ready|built|done)(?: yet)?)[\s?!.]*$/i,
  /^(?:你好|嗨|哈喽)?[，,！! ]*(?:(?:这个?|它|你|and\.?bot)(?:能|可以|会)?(?:帮我|为我|给我)?(?:做|干)?(?:些)?(?:什么|啥)|(?:这个?|它|你)?(?:对我)?有(?:什么|啥)(?:用|好处|价值|帮助)|(?:这个?|它)?(?:要)?(?:怎么|如何)用|(?:这个?|它|你)是(?:干|做)(?:什么|啥|嘛)(?:用)?的|(?:bot|它)?建好了(?:吗|没|没有)?)[？?！!。.呢吗啊呀\s]*$/i,
];
// The settings the review page opens with (round 6, 11-03: "Reaching out" was Quiet on Feishu and WhatsApp drafts of people
// who had said whom they want to meet, so no card would reach them unless they changed it). What they chose on the page
// or said in the chat is kept; reaching out they never set is active once they stated an intent (whom or what they want
// to meet this time), and quiet otherwise, as before.
export function reviewPrefs(stored, aims) {
  // Notification starts at Immediate (11-03, the user, 9d73bdc)
  const p = { notify: "now", when: ["count", "breaks"], mode: null, ...(stored || {}) };
  // active unless they choose quiet (11-05, the user: "默认本来就应该是主动呀")
  if (!SETTINGS.reach.includes(p.reach)) p.reach = "active";
  return p;
}
export const aboutUs = (text) => { const t = String(text || "").trim(); return ABOUT_US.some((re) => re.test(t)); };
// one message → the changed list and what changed, or {error} when the model did not answer; settings said in it come
// back as {settings} for the review page (notify, when, reach, contact), never as items
export async function sayAims(env, list, text, { zh = true, src = "chat", next, model = MODEL, who = {}, asked = "" } = {}) {
  text = clip(text, 1500);
  if (!text || aboutUs(text)) return { aims: list, changed: [] };
  let r;
  try { r = await env.BIO_LLM.chat({ model, max_tokens: 1500, messages: [{ role: "user", content: ASK(list, text, zh, who, asked) }] }); }
  catch (e) { return { error: "model_unreachable" }; }
  const d = r && r.ok ? parse(r.text) : null;
  if (!d || !Array.isArray(d.ops)) return { error: "model_no_answer" };
  const out = list.map((x) => ({ ...x })), changed = [], at = Date.now(), settings = {};
  // a quote must be their words; when the model's is not, the whole message stands in
  const quote = (q) => { q = clip(q, 160); return q && text.includes(q) ? q : clip(text, 160); };
  // one stretch of their words gives one item (11-02: V1's a1 and a2 both quoted the same sentence)
  const bare = (s) => String(s || "").replace(/[\s\p{P}\p{S}]+/gu, "").toLowerCase();
  const said = new Set(out.map((x) => bare(x.q)).filter(Boolean));
  for (const o of d.ops) {
    if (o.op === "set") {
      for (const [k, ok] of Object.entries(SETTINGS)) {
        if (k === "when") { const w = (Array.isArray(o.when) ? o.when : []).filter((x) => ok.includes(x)); if (w.length) settings.when = [...new Set(w)]; }
        else if (ok.includes(o[k])) settings[k] = o[k];
      }
      if (settings.when && !settings.notify) settings.notify = "digest";
    } else if (o.op === "add" && KIND[o.k] && line(o.t)) {
      const q = quote(o.q), key = bare(q);
      if (key && said.has(key)) continue;
      said.add(key);
      const it = { id: next(), k: o.k, t: line(o.t), q, src, at };
      out.push(it); changed.push({ op: "add", ...it });
    } else if (o.op === "edit") {
      const it = out.find((x) => x.id === o.id); if (!it) continue;
      if (line(o.t)) { it.t = line(o.t); it.q = quote(o.q); }
      if (typeof o.note === "string") it.note = clip(o.note, 30);
      it.at = at; changed.push({ op: "edit", ...it });
    } else if (o.op === "remove") {
      const i = out.findIndex((x) => x.id === o.id); if (i < 0) continue;
      changed.push({ op: "remove", ...out[i] }); out.splice(i, 1);
    }
  }
  return { aims: out, changed, ...Object.keys(settings).length ? { settings } : {} };
}

// the list as material for their bot: what they want this time, in their own words. One paragraph, with no "#" heading
// and no blank line (11-02): the relay cuts a source at its headings and blank lines and drops a piece under 40
// characters once the source has one, so "## 兴趣\n- RAG 研究与应用" was cut away and qinye's bot kept only the opening
// line, a frame with nothing in it ("具体内容是空的"). A group with nothing in it is left out, the line about brackets is
// there only when one has a note, and their words are quoted only where they differ from the item's line.
export function aimsText(list, zh = true) {
  list = (list || []).filter((x) => x && String(x.t || "").trim());
  if (!list.length) return "";
  const said = (x) => x.q && x.q !== x.t ? (zh ? `　原话：「${x.q}」` : ` (their words: "${x.q}")`) : "";
  const item = (x) => `- ${x.t}${x.note ? (zh ? `（${x.note}）` : ` (${x.note})`) : ""}${said(x)}`;
  const groups = zh ? [["intent", "这次想达成："], ["interest", "兴趣："], ["taste", "口味和玩法："]] : [["intent", "This time:"], ["interest", "Interests:"], ["taste", "Taste:"]];
  const kind = (x) => (KIND[x.k] ? x.k : "intent");
  const body = groups.map(([k, h]) => { const xs = list.filter((x) => kind(x) === k); return xs.length ? `${h}\n${xs.map(item).join("\n")}` : ""; }).filter(Boolean).join("\n");
  const head = zh ? "本人说的：这次想达成什么、对什么感兴趣、喜欢吃喝玩什么。" : "What they said: what they want this time, what they are into, what they like to eat, drink and play.";
  const cond = list.some((x) => x.note) ? (zh ? "括号里是本人加的限定，要照做。" : " A note in brackets is their own condition; follow it.") : "";
  return `${head}${cond}\n${body}`;
}

// taste from their own documents (11-01): what they like to eat, drink and play, only where their material says so,
// each with the exact words it came from; the review page shows them as tags they can drop
export async function tasteFromDocs(env, material, { zh = true, have = [] } = {}) {
  if (!String(material || "").trim()) return [];
  const ask = `下面是一个人自己交来的资料。找出 TA 生活里的口味和玩法：爱吃爱喝的、爱玩的游戏和运动、宠物、常去的地方、小爱好。只要资料里本人明确写到的，不要工作和研究方向，不要猜。最多 5 条。
已经有的（不要重复）：${have.join("；") || "（无）"}
每条：t 是不超过 12 个字的短话（英文不超过 6 个词）${zh ? "，用中文" : ", in English"}；q 是资料里对应的原文，逐字照抄，不超过 60 个字。
只输出 JSON：{"items":[{"t":"","q":""}]}

<资料>
${String(material).slice(0, 24000)}
</资料>`;
  let r;
  try { r = await env.BIO_LLM.chat({ model: TEXT, max_tokens: 600, messages: [{ role: "user", content: ask }] }); } catch (e) { return []; }
  const d = r && r.ok ? parse(r.text) : null;
  return (Array.isArray(d?.items) ? d.items : []).filter((x) => line(x?.t) && clip(x.q, 200) && String(material).includes(clip(x.q, 200))).slice(0, 5).map((x) => ({ t: line(x.t), q: clip(x.q, 160) }));
}
