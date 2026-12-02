// The context judgment of a chat turn (11-23, the user, after the first 30 conversation tests scored 54%: the system
// read only the newest sentence, never what the screen had just given them; "分头优化后再测"). Three layers:
//   1. STATE, written by code when a turn ends (ctxAfter): what was given last (the ordered people of a grid, an agenda
//      or paper answer, a request sent), the conditions in force (city, seniority, topic, who is excluded), the parts
//      of the last message, the node. Never guessed by a model.
//   2. JUDGMENT, one model call that reads state + the newest sentence (judgeMessages → parseJudge):
//        {refers_to, action, pick, filter_delta, subtasks}
//      No word lists and no patterns decide what a message means.
//   3. RULES the harness then holds to (judgeLines, judgeBlocks, mergeFilters, needOf): a pick is that person, a refine
//      keeps every earlier condition, the waiting-suggestions queue answers only someone who asked for it, and a message
//      with several things in it is answered in full in the same turn.
// This file is pure (no env, no storage), so the same code runs in the relay and in the offline scoring script
// (tests/eval/ctx-judge-eval.mjs).

export const REFERS = ["last_people", "last_agenda", "last_paper", "last_knock", "last_person", "last_card", "earlier_people", "none"];
export const ACTIONS = ["select", "refine", "more", "new_find", "ask_fact", "agenda", "papers", "knock", "knock_status", "settings", "queue", "cards", "chitchat", "recall"];
export const CTX_TTL = 12 * 3600e3;
// the session record outlives the screen state: the conference week, not one sitting (11-24)
export const HIST_TTL = 7 * 24 * 3600e3;
const KINDS = ["people", "agenda", "paper", "knock", "person", "text", "none"];

const s = (x, n = 200) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const arr = (x) => Array.isArray(x) ? x : x == null || x === "" ? [] : [x];
const uniq = (a) => [...new Set(a.map((x) => s(x, 120)).filter(Boolean))];
// a condition in words: a model sometimes writes {} or {key: value} where a list of phrases is meant (11-24, the long
// run: other: {} reached the search as the condition "[object Object]", and 66 of 80 people could not be told on it)
const plain = (v) => v != null && typeof v !== "object" && String(v) !== "";
// ({key, value} is one condition, "key: value": 11-25, f003, other: [{key: "students_only", value: "yes"}])
const pairOf = (x) => plain(x.key ?? x.name) && plain(x.value) && Object.keys(x).every((k) => ["key", "name", "value"].includes(k)) ? [`${String(x.key ?? x.name).replace(/_/g, " ")}: ${x.value}`] : null;
const words = (v) => arr(v).flatMap((x) => x && typeof x === "object" ? (Array.isArray(x) ? x.filter(plain) : pairOf(x) || Object.entries(x).filter(([, y]) => plain(y)).map(([k, y]) => `${k.replace(/_/g, " ")}: ${y}`)) : plain(x) ? [x] : []);
const worded = (v) => Array.isArray(v) ? v.filter(plain).join(", ") : plain(v) ? String(v) : "";

export const emptyFilters = () => ({ topic: "", city: "", seniority: "", exclude: [], other: [] });
export function normFilters(f) {
  const o = f && typeof f === "object" ? f : {};
  // other: every further condition in words (job seeking, real-robot experience, industry not academia): the first
  // end-to-end run lost "只要在找工作的" because only four named conditions had a place (11-23)
  const extra = Object.entries(o).filter(([k, v]) => !["topic", "city", "seniority", "exclude", "other", "student", "no_own_org"].includes(k) && worded(v)).map(([k, v]) => `${k.replace(/_/g, " ")}: ${worded(v)}`);
  // student: "yes" (students only) | "no" (no students) | "": held by the search from each person's own stage, not by a
  // model (11-24, networking: "UCSD PhD candidate" passed "no students"); an exclude that is just the word is that field
  // (and a seniority that is just the word is "students only": 11-25, networking on f003, "Only students" came back as
  // seniority "students", which a model checks per person, so the search's own student filter never ran)
  // (and a further condition that is the student question under another name, "students only: yes")
  const all = [...words(o.other), ...extra], otherStu = all.map(stuCond).find(Boolean) || "";
  const exStu = arr(o.exclude).some(isStudentWord), senStu = isStudentWord(o.seniority), student = studentOf(o.student) || (exStu ? "no" : senStu ? "yes" : otherStu);
  return { topic: s(o.topic, 300), city: s(o.city, 60), seniority: senStu ? "" : s(o.seniority, 120), exclude: uniq(arr(o.exclude).filter((x) => !isStudentWord(x))), other: uniq(all.filter((x) => !stuCond(x))).slice(0, 8), ...student ? { student } : {}, ...ownOrgOf(o.no_own_org) ? { no_own_org: true } : {} };
}
// leaving out people of their own organisation (11-28 walk 2.2, the user: "排除自己单位这个能力后端要支持" "是用检索字段去控制的。
// 而且是双向的"): a field the search holds from the affiliation, never a condition a model checks person by person
const ownOrgOf = (v) => v === true || ["yes", "true"].includes(String(v ?? "").trim().toLowerCase());

const studentOf = (v) => { const t = String(v ?? "").trim().toLowerCase(); return t === "yes" || t === "true" ? "yes" : t === "no" || t === "false" ? "no" : ""; };
// a further condition whose key is that same field's name ("students only: yes"): its yes or no, else ""
const stuCond = (x) => { const [k, ...v] = String(x ?? "").split(": "); return ["student", "students", "student only", "students only"].includes(k.trim().toLowerCase()) ? studentOf(v.join(": ")) : ""; };
const isStudentWord = (x) => ["student", "students", "学生", "學生"].includes(String(x ?? "").trim().toLowerCase());
// refine: what they add is added, what they drop is dropped, everything else stays as it was
export function mergeFilters(filters, delta) {
  const f = normFilters(filters), add = delta?.add && typeof delta.add === "object" ? delta.add : {}, drop = delta?.drop;
  const dropKeys = new Set(arr(drop && typeof drop === "object" && !Array.isArray(drop) ? Object.keys(drop) : drop).map((k) => s(k, 40).toLowerCase()));
  const dropVals = drop && typeof drop === "object" && !Array.isArray(drop) ? drop : {};
  for (const k of ["topic", "city", "seniority"]) {
    if (dropKeys.has(k)) f[k] = "";
    if (s(add[k]) && !(k === "seniority" && isStudentWord(add[k]))) f[k] = k === "topic" ? s(add[k], 300) : s(add[k], 120);
  }
  if (dropKeys.has("student")) delete f.student;
  if (dropKeys.has("no_own_org")) delete f.no_own_org;
  if (ownOrgOf(add.no_own_org)) f.no_own_org = true;
  if (studentOf(add.student)) f.student = studentOf(add.student);
  else if (arr(add.exclude).some(isStudentWord)) f.student = "no";
  else if (isStudentWord(add.seniority)) f.student = "yes";
  if (dropKeys.has("exclude")) { const gone = uniq(arr(dropVals.exclude)).map((x) => x.toLowerCase()); f.exclude = gone.length ? f.exclude.filter((x) => !gone.includes(x.toLowerCase())) : []; }
  f.exclude = uniq([...f.exclude, ...arr(add.exclude).filter((x) => !isStudentWord(x))]);
  if (dropKeys.has("other")) f.other = [];
  // a condition under any other key is kept in words; the same key said again replaces its earlier value
  for (const [k, v] of Object.entries(add)) {
    if (["topic", "city", "seniority", "exclude", "student", "no_own_org"].includes(k)) continue;
    if (k === "other") { f.other = uniq([...f.other, ...words(v)]); continue; }
    if (!worded(v)) continue;
    const label = `${k.replace(/_/g, " ")}: `;
    f.other = uniq([...f.other.filter((x) => !x.startsWith(label)), `${label}${worded(v)}`]);
  }
  // (the student question written as a further condition is the student field, unless this change set it by name)
  const os = f.other.map(stuCond).find(Boolean);
  if (os) { if (!studentOf(add.student)) f.student = os; f.other = f.other.filter((x) => !stuCond(x)); }
  for (const k of dropKeys) if (!["topic", "city", "seniority", "exclude", "other", "student", "no_own_org"].includes(k)) f.other = f.other.filter((x) => !x.startsWith(`${k.replace(/_/g, " ")}: `));
  // a drop that names a condition by its value instead of its key ("drop": ["faculty"] for seniority "faculty";
  // 11-24, the conditions set: the condition stayed) lifts the condition that holds that value
  for (const k of dropKeys) if (!["topic", "city", "seniority", "exclude", "other", "student", "no_own_org"].includes(k) && k.length >= 3) {
    if (f.seniority && f.seniority.toLowerCase().includes(k) && !s(add.seniority)) f.seniority = "";
    if (f.city && f.city.toLowerCase() === k && !s(add.city)) f.city = "";
    f.exclude = f.exclude.filter((x) => x.toLowerCase() !== k);
    f.other = f.other.filter((x) => !x.toLowerCase().split(": ").slice(1).join(": ").includes(k));
  }
  f.other = f.other.slice(0, 8);
  return f;
}

// the need a people search runs on, every condition written out (the search reads one sentence)
export function needOf(filters) {
  const f = normFilters(filters);
  return [f.topic, f.city ? `only people who are in ${f.city} or attend in ${f.city}` : "", f.seniority ? `seniority: ${f.seniority}` : "", f.student === "yes" ? "students only" : f.student === "no" ? "no students" : "", f.no_own_org ? "not people of your own organisation" : "", ...f.exclude.map((x) => `not ${x}`), ...f.other.map((x) => `must be: ${x}`)].filter(Boolean).join("; ");
}

// Conditions set for every later search of people ("no students from here on"), kept apart from the conditions of one
// search (11-24, the long run: 0 of 5; a rule set at turn 10 was gone at the next new search, because a new search
// starts from what its own message states). Same form as filters, no topic.
const hasConds = (f) => !!(f && (f.city || f.seniority || f.student || f.no_own_org || f.exclude?.length || f.other?.length));
export function standingOf(st) { const f = normFilters({ ...st && typeof st === "object" ? st : {}, topic: "" }); return hasConds(f) ? f : null; }
// after this message: what it adds is added, what it lifts is lifted
// a person's rules as their own log has them (instant/person-log.js rules(), in order), over a chat's state: the rules
// and their words become theirs on every device (11-25, "换设备的应该按用户归一"); the chat's other state is untouched
export function personRules(ctx, rows) {
  let st = null; const said = {};
  for (const r of Array.isArray(rows) ? rows : []) {
    const drop = Array.isArray(r?.drop) ? r.drop : Object.keys(r?.drop || {});
    st = standingAfter(st, { standing: { add: r?.add || {}, drop } });
    for (const k of Object.keys(r?.add || {})) said[k] = { words: s(r.words, 200), at: +r.at || 0 };
    for (const k of drop) delete said[k];
  }
  const c = ctx && typeof ctx === "object" ? { ...ctx } : {};
  delete c.standing; delete c.standing_said;
  if (st) { c.standing = st; for (const k of Object.keys(said)) { const v = st[k]; if (!(Array.isArray(v) ? v.length : v)) delete said[k]; } if (Object.keys(said).length) c.standing_said = said; }
  return c;
}
export function standingAfter(prev, j) {
  const d = j?.standing;
  return d ? standingOf(mergeFilters({ ...standingOf(prev) || emptyFilters(), topic: "" }, { add: { ...d.add, topic: "" }, drop: d.drop })) : standingOf(prev);
}
// a refine on the search on screen: what the message changes for this search, and what it lifts for every search
// ("students are fine again from now on" also lifts it from the search on screen)
export function refined(base, j) {
  const d = j?.filter_delta || { add: {}, drop: [] }, sd = j?.standing?.drop, lift = Array.isArray(sd) ? sd : sd && typeof sd === "object" ? Object.keys(sd) : [];
  return mergeFilters(base, lift.length ? { add: d.add, drop: [...arr(Array.isArray(d.drop) ? d.drop : Object.keys(d.drop || {})), ...lift] } : d);
}
// one search's conditions under the standing ones: what the search itself states wins where both name the same thing
export function underStanding(filters, st) {
  const b = standingOf(st);
  if (!b) return filters;
  const f = normFilters(filters), student = f.student || b.student;
  return { topic: f.topic, city: f.city || b.city, seniority: f.seniority || b.seniority, exclude: uniq([...b.exclude, ...f.exclude]), other: uniq([...b.other, ...f.other]).slice(0, 8), ...student ? { student } : {}, ...f.no_own_org || b.no_own_org ? { no_own_org: true } : {} };
}

// the session record as the models read it: who was opened and knocked, in order, and the earlier lists of people,
// numbered backwards from the one on screen
export function sessionOf(h, screen) {
  if (!h || typeof h !== "object") return null;
  const nm = (i) => s(i?.label || i?.handle, 90), knocked = (h.knocked || []).map(nm).filter(Boolean);
  const opened = (h.opened || []).map((i) => nm(i) && `${nm(i)}${i.from ? ` (number ${i.n} of the list for "${s(i.from, 80)}")` : ""}`).filter(Boolean);
  // (searches_back: how many searches back from the screen a list is, counted here and not by the model; the cards of
  // people named in an answer are no search and get none. 11-24, the long run: "回到两次搜索之前" was counted over those
  // rows too, and landed on one)
  // (11-25, the long run on Sonnet, against a corrected gold: counting back starts at their latest search, wherever it
  // stands. With an agenda answer's cards on the screen, the latest search had left it and was counted as "one back",
  // so "回到两次搜索之前" landed one search short; and a further page of a search ("more") was counted as a search of its
  // own. A page keeps its search's number, and searches_back = the latest search's number minus this one's: 0 is the
  // latest search itself, when that is no longer what the screen shows)
  const onScreen = screen?.items?.length && !screen.named ? (screen.first > 1 ? "page" : "search") : "", latest = (+h.searches || 0) + (onScreen === "search" ? 1 : 0);
  const earlier = [...h.lists || []].reverse().map((l, k) => ({ list: k + 1, ...l.b ? { batch_no: l.b } : {}, ...l.n ? { search_no: l.n, ...l.page ? { further_page_of_that_search: true } : {} } : {}, ...l.named || !l.n || l.page ? {} : { searches_back: latest - l.n }, searched: l.named ? "people named in an answer about the programme, not a search" : s(l.query, 120), people: (l.items || []).map(nm) })).filter((l) => l.people.length);
  // (every search by its number and words, also once its people left the six lists kept here: 11-25, the multi-hop
  // run: "my first search", 27 turns in, was no longer among them, and was searched again or answered "I only have the
  // card images". Its people are in the conversation's memory, and the record says so)
  const listedB = new Set((h.lists || []).map((l) => l.b).filter(Boolean)), listedN = new Set((h.lists || []).map((l) => l.n).filter(Boolean)), older = (h.qs || []).filter((x) => x && (x.b ? !listedB.has(x.b) : x.n && !listedN.has(x.n))).map((x) => ({ ...x.b ? { batch_no: x.b } : {}, ...x.n ? { search_no: x.n, searched: s(x.q, 120) } : { searched: "people shown with an answer about the programme, not a search" }, ...x.t ? { row: x.t } : {} }));
  const chose = (h.chose || []).map((c) => `${c.kind === "paper" ? "paper" : "session"}: ${s(c.label, 160)}${c.said ? ` (their words: "${s(c.said, 120)}")` : ""}`);
  if (!opened.length && !knocked.length && !earlier.length && !chose.length && !older.length) return null;
  const distinct = +h.openedCount || new Set((h.opened || []).map((i) => i.handle || i.label)).size;
  return { ...opened.length ? { opened, opened_count: distinct, opened_times: Math.max(+h.opens || 0, opened.length) } : {}, ...knocked.length ? { knocked } : {}, ...chose.length ? { chose } : {}, ...older.length ? { older_searches: older } : {}, ...earlier.length ? { earlier_people: earlier, ...+h.searches ? { searches_before_screen: +h.searches } : {}, ...+h.batches ? { batches_before_screen: +h.batches } : {} } : {} };
}
export function normState(st) {
  const o = st && typeof st === "object" ? st : {};
  const last = o.last && typeof o.last === "object" ? o.last : {};
  const kind = KINDS.includes(last.kind) ? last.kind : "none";
  const lst = (x) => x && Array.isArray(x.items) && x.items.length ? { items: x.items.map((i) => s(typeof i === "string" ? i : i?.label || i?.name || i?.handle, 160)).filter(Boolean).slice(0, 24), ...x.query ? { query: s(x.query, 200) } : {} } : null;
  return {
    node: s(o.node, 60),
    last: { kind, items: (Array.isArray(last.items) ? last.items : []).map((i) => s(typeof i === "string" ? i : i?.label || i?.name || i?.handle, 200)).filter(Boolean).slice(0, 24), ...last.query ? { query: s(last.query, 200) } : {}, ...last.first > 1 ? { first_number_on_screen: +last.first } : {} },
    filters: normFilters(o.filters),
    ...standingOf(o.standing) ? { standing: (({ topic, ...r }) => r)(standingOf(o.standing)), ...o.standing_said && typeof o.standing_said === "object" ? { standing_said: Object.fromEntries(Object.entries(o.standing_said).slice(0, 8).map(([k, v]) => [s(k, 30), s(v?.words, 160)])) } : {} } : {},
    ...o.standing_ask && Array.isArray(o.standing_ask.keys) && o.standing_ask.keys.length ? { standing_ask: { keys: o.standing_ask.keys.map((k) => s(k, 30)).slice(0, 4), held_search: s(o.standing_ask.need, 300) } } : {},
    // lists given earlier and still on their screen, for "back to those people"
    ...lst(o.people) && kind !== "people" ? { people: lst(o.people) } : {},
    ...lst(o.agenda) && kind !== "agenda" ? { agenda: lst(o.agenda) } : {},
    ...lst(o.paper) && kind !== "paper" ? { paper: lst(o.paper) } : {},
    // the item(s) of a list they last picked or were answered about: "her", "that one", "ok, knock" mean these
    ...o.focus && Array.isArray(o.focus.pick) && o.focus.pick.length ? { focus: { list: ["people", "agenda", "paper"].includes(o.focus.list) ? o.focus.list : "people", pick: o.focus.pick.map((x) => +x).filter((x) => Number.isInteger(x) && x > 0).slice(0, 8) } } : {},
    ...o.talking_to ? { talking_to: s(o.talking_to, 80) } : {},
    ...Array.isArray(o.cards) && o.cards.length ? { cards: o.cards.map((c) => s(c, 160)).slice(0, 6) } : {},
    ...Array.isArray(o.asked) && o.asked.length > 1 ? { last_message_parts: o.asked.map((c) => s(c, 120)).slice(0, 4) } : {},
    ...Array.isArray(o.recent) && o.recent.length ? { recent: o.recent.map((c) => s(c, 300)).slice(-6) } : {},
    ...sessionOf(o.hist, o.people) ? { session: sessionOf(o.hist, o.people) } : {},
    // what they opened on their page and the list they write from (POST /opened, 11-30): facts, read with the rest
    ...Array.isArray(o.opened_items) && o.opened_items.length ? { opened_items: o.opened_items.slice(0, 4).map((x) => ({ kind: s(x.kind, 10), title: s(x.title, 200), ...x.abstract ? { abstract: s(x.abstract, 300) } : {}, minutes_ago: +x.minutes_ago || 0 })) } : {},
    ...["papers", "posters", "agenda"].includes(o.in_sheet) ? { in_sheet: o.in_sheet } : {}
  };
}

export const JUDGE_SYS = `You read ONE newest message from an attendee chatting with their conference network, together with what the chat last gave them, and say what the message refers to and what they want done. You do not answer them.

STATE tells you, as facts:
- last: the thing most recently put on their screen. kind "people" = the batch of people shown last (items are in screen order, 1 first; "the third one" is the third of THIS batch, also after they asked for more; when first_number_on_screen is given the screen numbered this batch from that number, so "7" is that number on the screen); "agenda" = sessions, workshops or events; "paper" = papers; "knock" = a request to meet someone that was sent for them; "person" = an answer about one person; "text" = plain words; "none" = nothing yet.
- people / agenda / paper: earlier lists still on their screen, when last is something else.
- filters: the conditions their people search runs on now (topic, city, seniority, exclude).
- cards: suggestion cards or requests to meet that the network pushed to them and that still wait for their answer. These are a different thing from a grid they asked for.
- focus: the item(s) of a list they picked or were answered about most recently (list + numbers in screen order). A message that points at someone or something without a number ("her", "him", "他", "that one", "ok, knock", "那就认识一下", "what's her latest paper?") means the focus: refers_to is that list and pick is the focus numbers.
- talking_to, last_message_parts, recent: who they were just asking about, the parts of their previous message, the last lines of the conversation.

Output ONLY one JSON object:
{"refers_to":"last_people|last_agenda|last_paper|last_knock|last_person|last_card|none","action":"select|refine|more|new_find|ask_fact|agenda|papers|knock|knock_status|settings|queue|cards|chitchat","pick":[numbers]|"all"|null,"against":[numbers]|null,"back":number|null,"filter_delta":{"add":{...},"drop":[...]}|null,"subtasks":[{"action":"…","text":"…"}],"names":["…"]}

names: the people the message itself names, by name or @handle, exactly as written there (["simmira"], ["Ada Lin"]); an empty list when it names nobody (it points at a list, describes whom it wants, or says "her").

refers_to: which thing on their screen the message leans on. A message that stands on its own is "none", even right after a grid. Use an earlier list (people, agenda, paper) when they go back to it ("back to those people", "回到刚才那批人").

pick: which items of that list, 1-based in screen order (a number they say that is past the end of the list is still written as that number, never left out or moved to another list); -1 is the last one, -2 the one before it; "all" ONLY when they say every one of them (all of them, 都, 全部, 这几个都, both when two were shown). null when they single out no item: a question or a search about the list as a whole ("where?", "几点", "find investors who'd be at those", "the authors of those posters") is null, and so is a list with one item. A name or a description that matches exactly one item is that item's number. No number and a focus in STATE: the focus numbers. A message that sets the one in focus beside another item (\"how does it compare to the first?\", \"和第二个比呢\", \"is it better than #2\") is still about the one in focus: pick is the focus numbers, and \"against\" holds the number(s) it is compared with (\"the first\" → against [1]). against is only for that; leave it null otherwise. A person they name (a name or an @handle) who is NOT one of the listed items is not on the list: refers_to none and pick null, whatever is in focus ("knock simmira" after a grid without simmira is a request to simmira, not to anyone on the grid). A name always wins over the focus and over the list.

action, what they want done:
- select: they point at a person and want that person in detail, or simply choose them ("the second one", "第二个", "tell me more about the last one", "the one from Oxford"); also any question about the person themself (are they in Sydney, do they go to Atlanta, when are they free, do they run, are they hiring, would they fit us), and a question about the people behind a session or paper last shown (is its speaker hiring? is the first paper's author on the job market? is the second author in Sydney?) with refers_to that list and pick that item. On a list of sessions or papers, choosing an item or wanting it explained is agenda or papers, not select.
- refine: they change the conditions of the people search just shown or shown earlier (a city or region, seniority, students or not, job seeking or hiring, experience, kind of organisation, a narrower or wider topic, leaving someone out, what they are looking for now, "more like the first one" with that pick, "none of these are X"). Fill filter_delta. A question that filters the people already shown ("which of them also run?", "谁投过机器人硬件") is refine too, except by being behind a session or paper they name ("which of them speak at the X workshop?", "这些人里谁是那篇论文的作者"): that is agenda or papers with refers_to last_people and pick null, read from the programme. Words like "actually only Sydney", "not students", "more senior", "不要学生", "只要悉尼" are refine, never a new search and never a request for waiting suggestions.
- more: they want further people for the very same search, nothing changed ("more", "还有吗", "anyone else", "再来几个") right after a grid they asked for.
- new_find: a people search on a subject that is not the one on screen, or the first one; also asking the network to recommend or pick people for them now ("who should I meet given my card", "按现在的卡给我推荐几个人"). People around a session or paper last shown ("who here is likely to be there?", "anyone working on this?") is new_find with refers_to last_agenda or last_paper, and pick only when they name particular items.
- ask_fact: a factual question about logistics or rules: wifi, food, coffee, the address, getting there, time zones, whether something is streamed or recorded, whether it needs registration.
- agenda: what is on, when and where: sessions, workshops, tutorials, talks, orals, posters, the expo and its booths and hours, socials, parties, side events, times and rooms, getting on a list for one; also the sessions of picked people, and when or where a paper is presented. A bare "what time is it?", "when?" or "where?" right after sessions were shown asks for their time or room (agenda, refers_to last_agenda), not for the clock.
- papers: about papers: which there are on a subject, one in detail (its idea, its authors, whether it is at this conference), the paper of an oral or poster they name; also the papers of picked people ("what is the second one's paper about" is papers with refers_to last_people and that pick).
- knock: everything about requests to meet, ONLY toward people they choose themselves: someone they name, pick from a list, or a yes to the network's offer to send a request to someone ("要我帮你敲 X 吗？" → "好"). Asking the network to find people, start a group or "ask around for the right people" is new_find, not knock: they have not chosen anyone yet. Requests to meet: they want to meet, be introduced to, or have words passed to someone ("I'd like to meet all of them", "都想认识", "introduce me to the first two", "ask her if she is hiring" when it is a message for her), with pick when a list is meant, and with refers_to none when they describe whom to reach instead of pointing at a list ("knock the top RL candidate in Atlanta for me"); and more words for someone a request already went to, or taking it back ("tell her I'm free Tuesday afternoon", "把我的邮箱也给他", "cancel the third one"): that is knock with refers_to last_knock.
- knock_status: they ask where a request stands or want to be told about it, with nothing new to send: whether the person answered, telling them when a reply comes, who asked to meet them ("let me know when they reply", "did she answer?", "someone knocked me?", "对方回了告诉我") — refers_to last_knock when one was just sent.
- settings: about their own card, profile, data or the service around them: change what it holds (add a skill, change intent, mode, handle), what others can see of them, what a request sends about them, where the network knows things from, getting this on another chat app (WeChat, WhatsApp), notifications; also wanting to see their own card ("what does my card look like now?", "show me" right after a change to it).
- queue: ONLY when they plainly ask whether the network has new suggestions or recommendations already waiting for them ("any new recommendations for me?", "有没有新推荐", "anything new for me today?"). Asking it to recommend people now is new_find, not queue. A short follow-up after a grid ("more", "the second", "only Sydney", "all of them", "yes") is never queue.
- cards: they answer a suggestion card or a request listed in STATE.cards (yes, no, later, a number for it). Only when STATE.cards is not empty and the message is an answer to it.
- chitchat: thanks, a greeting, an acknowledgement or a reaction, nothing asked or to be done ("好的", "ok thanks", "haha"). Its refers_to is the thing it reacts to.

filter_delta (for refine and for new_find, else null). For new_find it is the whole set of conditions the message itself states, with nothing carried over from before: topic = the subject they search on, and every other condition it names ("RL people, no students" is topic RL, student "no"); a search with a subject and nothing else has only topic. student is "yes" when they want students only (students, PhD students, 只要博士生, 要学生) and "no" when they want none (no students, not students, 不要学生); being a student or not is always written there and never in seniority or exclude, while senior, postdoc, professor and the like stay in seniority; leaving out people of their own organisation is never a condition of the search: it is their account setting (set_own_org) ("PhD students in Sydney working on X" is topic X, city Sydney, student "yes"). city is only the event city they attend or present in; where someone lives or works (a country, a region, "US-based") is its own condition, based_in. For refine: add = the conditions they add or change: topic, city, seniority, student, exclude (a list of what to leave out, e.g. ["industry labs"]), and any further condition under a short key of its own with its value in words (status: "job seeking", experience: "real-robot experience", org_type: "industry"); every condition they state must be in add, none may be left out because it has no named key; drop = the keys they lift (["city"] for "anywhere is fine"). For refine, never repeat conditions that are already in filters and stay as they are. Only hard conditions on the people go in filter_delta, since each is checked person by person and whoever fails one is left out: a soft wish ("ideally", "preferably", "if possible", 最好, 优先, 尽量) is never in filter_delta under any key, city included ("最好在 Sydney" sets no city; it is a part with must false). Food and drink, of the plan or the asker's own diet (清真, 吃素, no alcohol, 早茶, 火锅), are never in filter_delta under any key, topic included: they go in "meal". topic is what the people's own work or life is about that they search on; a social plan itself (a dinner, drinks, a run, 喝早茶) is not a topic: "想找会说粤语的人去喝早茶" is language "Cantonese" and no topic; "RL people for dinner" is topic RL.

subtasks: when the message holds several separate things to do (add this to my stack AND find people; a privacy question AND a search; two different kinds of people to find, such as researchers on one topic AND people who can do another job somewhere, each its own new_find), list each as {"action", "text": that part in their words} (a new_find part also gets its own "filter_delta", as above), in order, and set the top-level action to the first. One thing to do: an empty list. A reference plus what to do with it is one thing, not two.

Judge by meaning in the conversation, in any language. Never decide by a single word. Write the JSON only, with no words before or after it.`;

// the session record (11-24, the long run: 263 questions about the asker's own session, most sent to a person's agent or
// read onto the last grid): added to the judgment only when the state carries one (SESSION_REC)
const SESSION_SYS = `

STATE.session is the record of this conversation so far. Two counts run through it, and their words pick one: batch_no numbers every grid of people cards they were shown, in the order shown, whatever brought it (a search, a refine, more, or the people shown with an answer about the programme), so "the seventh batch", "第 3 批", "two grids ago" go by batch_no, and the grid on their screen now is batch batches_before_screen + 1; search_no and searches_back number their people searches only, so "my second search", "两次搜索之前" go by those and skip the grids that came with a programme answer. older_searches = the earlier grids whose people are no longer listed here: who was in them is kept in the conversation's memory under its row, so a question about one of them (who was in it, whom they opened from it, whether anyone in it does X) gives recall_terms with that search's words and is never a new search; opened = the people they opened or asked about, in order (1 = first), each with the list and place it was opened from, opened_times = how many opens in all, opened_count = how many different people that is; chose = the sessions or papers they picked from a list, with their words; knocked = the people a request to meet was sent to, in order; earlier_people = lists of people shown BEFORE the one now on their screen, numbered backwards (list 1 = the one right before the current one, 2 = the one before that), each with what was searched and its people in screen order. searches_back is given for every list that came from a search: how many searches back from their latest search it is (1 = the search before the latest; 0 = the latest search itself, when the screen now shows something else or a further page of it); a further page of a search (\"more\") carries its search's number and is not a search of its own, and rows of people named in an answer are not searches and have none. When two lists share a searches_back they are pages of one search: the first page unless they speak of the later one. Words that count back in searches ("go back 2 searches", "回到两次搜索之前", "three searches ago") give "back": that number, exactly as they said it, also when the record holds no such search; the list is then found from it and you need not count. Words that count batches or grids ("the batch before this one", "上一批", "two grids ago") go by batch_no and give "list": that entry's list number, with no back. search_no is the same list counted from the START of the conversation (1 = their very first search), and searches_before_screen says how many searches came before the list now on screen (so that one is search searches_before_screen + 1). Words that count from the start ("my first search", "the second search I did", "第二次搜的", "最开始那批") mean the list with that search_no, whatever its number counted backwards; when that is the list on screen it is last_people.
Two more readings come with it:
- refers_to "earlier_people" with "list": that list's number, and "list_words": the exact words of their message that say an older list is meant ("the grid before the last one", "go back 2 searches", "上一批", "you showed me earlier"), copied from it: they point at a person of an earlier list, by position ("the grid before the last one, open #3" is list 1, pick [3]) or by a description that fits one person of an earlier list and nobody of the current one ("the Atlanta memory person you showed me earlier"). pick is the position in THAT list. The action is what they want with that person (select, knock, papers, agenda). The list on their screen (STATE.last when it is people, else STATE.people) is always last_people, also when something else was shown since; a bare position or number with no word for an older list ("open the sixth", "the second one", "#3") means that list, never an earlier one, even when that list has fewer people than the number.
- action "recall": they ask about this conversation itself, with nothing new to look up or do: what they said, asked for or decided earlier, whom they opened first or last, how many people they have seen or opened, whom they sent a request to, what was shown or told to them before, what they noted about someone. refers_to none, pick null. It is never select, new_find, refine, ask_fact or settings, whoever is in focus. It is recall whatever its subject, when what they want is what was already said or shown here: "what was the paper Kai mentioned?", "which session did you tell me about this morning?", "what did she say about hiring?" ask for the earlier answer, not for a new look-up, so they are recall and not papers, agenda or select. The same holds when the question can only be answered with something they said earlier or with a list given earlier, put together: "which of the workshops you listed fits the goal I told you at the start?", "of the people I opened, who matches what I said I need?" are recall (recall_terms: the words for the thing said and for the list), not agenda or a new search, because the goal and the list are in this conversation and nowhere else. A question that asks something new about a person, a paper or a session (their work, their city, "what's her latest paper?", "when is that workshop?") keeps its own action.
Two keys go with ANY action, whenever they apply:
- "recall_terms": when answering this message needs something that was said, shown, chosen or decided earlier in this conversation, whatever the action is (a paper question about "the person I said I'd follow up with", an agenda question about "the workshop you told me she speaks at", a search "like my first one"): 2 to 5 short words or phrases to look for in the earlier conversation. Leave it out when the message stands by itself.
- "self_note": when in THIS message they state something about themselves that later answers should hold on to (what they came for, whom they look for, a constraint, a plan, a decision): that statement in one short line, in their words and language. Leave it out for questions and requests that state nothing about them.
- "standing_conflict": the keys of rules in STATE.standing that what THIS message asks for runs against (they ask for "PhD students to co-write" while "no students" stands; "people in Paris" while only Sydney stands), and that the message does not lift itself. Then they have not said which wins: give the keys, and the search waits for their answer. A message that only narrows within a rule is no conflict. Leave it out otherwise.
- STATE.standing_ask: the question just asked about such a conflict, with the search it holds. A yes, or any words that loosen the rule (学生也行, 城市不限, fine, ok), is standing {"drop": those keys} and action new_find with that search's need as filter_delta (the held search runs at once, nothing asked again). Words that loosen it for this one search only ("for this", "这次可以", "just this once") keep the rule: no standing drop, and the held search is new_find with its own conditions, which win over the rule for that search. A no keeps the rule and runs the held search under it, action new_find likewise.
- "standing": when THIS message sets a condition for every later search of people and not only for one search ("from here on", "for the rest of the week", "以后找人都不要学生", "之后都只看学术界的"), or lifts one that was set that way: {"add": {…}, "drop": […]} in the form of filter_delta, without topic. STATE.standing holds the ones in force. A condition stated for one search is filter_delta alone and never standing; a new_find's filter_delta still holds only what its own message states, the standing ones are added to it afterwards and never by you. When people are on screen and the new rule changes who fits, the action is still refine with the same condition in filter_delta.
For recall_terms, give the distinctive ones of what they ask about (a name, a topic, a title, a number, the word they used), written as they would stand in the conversation then; give a term in both languages when the conversation may hold either.
The JSON gets two more keys when refers_to is earlier_people: "list": number, "list_words": "…". A message with no such words is never earlier_people.`;
// The ask rewritten for the people search (11-27, the user on the find evals: "评测个 20 条连 Rewrite 都没有，这是在搞啥呀？"):
// each search's facets of one person, for find's keyword recall, the people index and the rerank (networking, FIND_STACK).
// Asked only where FIND_STACK is on for this person (o.dims given): elsewhere the judgment is as before.
const PARTS_SYS = (dims) => `

parts (only for new_find, refine or more; else leave it out): the people search rewritten as the facets of ONE person that it asks for (a topic, a role, a place, a school, a hobby, a score), at most 4, each {"text": a short English search line written the way a profile would say it ("forward deployed engineer, solutions engineer working with customers"), "dims": which of these kinds of profile item it would show up in: ${dims.join(", ")}, "keywords": up to 6, first the words they used exactly as written (an acronym or a name stays as it is: "JEV", "FDE", "QwenWork"), then the expanded or translated forms beside them, never replacing them; only words that tell this ask apart, never a word that fits nearly everyone at a research conference (machine learning, AI, deep learning, research, LLM, model) unless that word is the whole ask (11-27, networking: "machine learning" beside "JAX" matched 64 people and swamped it), "must": true when it is a hard condition they set (a school, a city, a hobby asked for, a score), false when it is the subject to rank on, "side": "life" when the facet is about life outside work (a meal, drinks, a run or sport, a hobby, travel, a social plan, food), "work" when it is about research, a job, a role, a paper or a skill; a social ask (dinner, a run, drinks) is ranked on life only, and research fit never stands in for it}. A condition on the people they want that sets them apart (a language they speak, a school, a city they are in: "会说粤语的人") is a part of its own with must true and keywords = their exact words then plain translations. A career stage that thousands share (student, PhD student, postdoc, professor, 博士生) is never a part of its own: it is held by filter_delta (student, seniority), and said in the topic part's text ("PhD student working on diffusion models"), since a part ranks on its own and a stage alone picks an arbitrary slice of everyone at that stage. Food or drink is never a part: what the meal or the place is, or the asker's own diet ("清真餐", "我吃素", "no alcohol for me", "vegetarian-friendly", "火锅，不吃猪肉"), goes in "meal" beside parts, never as a condition on the people (someone who eats meat can join a vegetarian dinner); "meal": the food and drink in their own words then plain translations ("清真 halal", "吃素 vegetarian; no alcohol"), only when they said some, else leave it out; "cuisine": only the cuisine or dish in it, their words then translations ("炸猪排 tonkatsu", "火锅 hot pot", "早茶 dim sum"), and left out when the meal holds only needs (清真, 吃素, vegan, no pork, no alcohol, an allergy, 不吃辣): a need is never a cuisine; with subtasks, each new_find subtask carries its own "meal" and "cuisine" when it has them. Everything stays what they said: never turn it into a religion, an origin or anything they did not say ("halal" is never "Muslim"). A refine's parts hold every condition still in force. With subtasks, each new_find subtask carries its own "parts" for that search, and the top-level parts are the first one's.`;
// a message that is only a subject (11-30, neu.rip: "3d graph" typed alone was answered "I'm not sure what you mean";
// the user: "为什么从poster paper出来要搜索个3d graph直接就傻了"): no action said what a bare subject is, so it was read as
// settings or asked back. Behind BARE_SUBJECT (staging first)
const BARE_SYS = `

One more reading of action:
- A message that is only a subject, a few words naming a topic with no verb and nothing asked about it ("3d graph", "diffusion for robots", "多模态 agent"), is a search on that subject and never a reason to ask back what they mean: new_find with filter_delta topic = that subject, and three subtasks in this order: new_find with "text" "people working on <the subject>", papers with "text" "papers on <the subject>", agenda with "text" "sessions on <the subject>", so they get the people, papers and sessions on it at once. When a session, paper or list is on the screen and the subject narrows it, it is refine or papers on that instead; when STATE.in_sheet says they write from the papers, posters or agenda list, it is papers (or agenda) on the subject only, no people.`;
// what they did on their page (11-30, the user: the open goes into context and routing decides, "应该是去路由"; "我明明是在
// 论文里搜，为什么还搜出了一些人？"): facts beside the rest, never a default
const PAGE_SYS = `

STATE.opened_items: papers, posters or sessions they opened on their page recently (newest first, minutes_ago, title and abstract). STATE.in_sheet: the list of their page they are writing from (papers, posters or agenda). Read them with everything else, by meaning: a subject typed from a list most likely asks for that list (papers for papers or posters, agenda for agenda), not for people; a message that fits something they just opened most likely asks about it (name it in the subtask text, e.g. "papers like <its title>"); a message that plainly means something else is that. They are facts about what they were doing, not a rule.`;
export function judgeMessages(state, text, o = {}) {
  return [
    { role: "system", content: JUDGE_SYS + (o.bare ? BARE_SYS : "") + (state?.opened_items?.length || state?.in_sheet ? PAGE_SYS : "") + (state?.hist ? SESSION_SYS : "") + (o.dims?.length ? PARTS_SYS(o.dims) : "") },
    { role: "user", content: `STATE:\n${JSON.stringify(normState(state))}\n\nNEWEST MESSAGE: ${String(text ?? "").slice(0, 800)}` }
  ];
}

export const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    refers_to: { type: "string", enum: REFERS },
    action: { type: "string", enum: ACTIONS },
    pick: {},
    against: {},
    standing_conflict: {},
    back: {},
    filter_delta: {},
    subtasks: { type: "array" }
  },
  required: ["refers_to", "action"]
};

// the model's JSON, checked field by field; null when it is not usable (the turn then runs as before)
export function parseJudge(o, state, text = null, opts = {}) {
  if (!o || typeof o !== "object") return null;
  const st = normState(state);
  let action = ACTIONS.includes(o.action) ? o.action : null;
  if (!action) return null;
  // conditions changed on a search that was never shown are a first search with those conditions
  if (action === "refine" && st.last.kind !== "people" && !st.people) action = "new_find";
  let refers_to = REFERS.includes(o.refers_to) ? o.refers_to : "none";
  // an earlier list is meant only when their own words say so (11-24, smoke on 1124c: "第六个" with four cards on screen was
  // read onto an old list that had a sixth): the judgment quotes those words (list_words), and they must stand in the
  // message; without them a position is on the list on screen
  if (refers_to === "earlier_people" && state?.hist) {
    const flat = (x) => String(x ?? "").toLowerCase().replace(/\s+/g, " ").trim(), w = flat(o.list_words);
    if (!w || (text != null && !flat(text).includes(w))) refers_to = st.last.kind === "people" || st.people ? "last_people" : "none";
  }
  const listOf = (r) => r === "last_people" ? (st.last.kind === "people" ? st.last : st.people) : r === "last_agenda" ? (st.last.kind === "agenda" ? st.last : st.agenda) : r === "last_paper" ? (st.last.kind === "paper" ? st.last : st.paper) : null;
  // an earlier list of people (the session record): its number counts back from the one on screen
  // (counting back in searches is done here, from the number they said: 11-25, testing's check of the count: with three
  // searches run, "回到三次搜索之前" and "两次搜索之前" both landed on the oldest, and "that batch" of a search with a
  // further page was taken as the page. The judgment gives the number (back); the list is the first page of the
  // search that many before their latest, and when there is none, that is said, never the nearest one)
  const hl = state?.hist?.lists || [], scr = state?.people, latestN = (+state?.hist?.searches || 0) + (scr?.items?.length && !scr.named && !(scr.first > 1) ? 1 : 0);
  const backN = Number.isInteger(o.back) && o.back >= 0 && o.back <= 99 ? o.back : null, backAt = backN == null ? -1 : hl.findIndex((l) => l.n && !l.page && !l.named && latestN - l.n === backN);
  let noback = null;
  if (backN != null && refers_to !== "none") {
    if (backAt >= 0) refers_to = "earlier_people";
    else if (backN > 0) { const kept = (state?.hist?.qs || []).find((x) => x.n && !x.page && latestN - x.n === backN); noback = kept ? { asked: backN, searched: s(kept.q, 120), ...kept.t ? { row: kept.t } : {} } : { asked: backN, before: Math.max(0, latestN - 1) }; refers_to = "none"; }
  }
  const ln = backAt >= 0 ? hl.length - backAt : refers_to === "earlier_people" ? Math.trunc(+o.list) : 0, el = ln >= 1 && ln <= hl.length ? hl[hl.length - ln] : null;
  if (refers_to === "earlier_people" && !el) refers_to = "none";
  const list = el || listOf(refers_to);
  // it cannot lean on a list that was never given
  if (["last_people", "last_agenda", "last_paper"].includes(refers_to) && !list) refers_to = "none";
  if (refers_to === "last_card" && !st.cards) refers_to = "none";
  const n = list?.items?.length || 0, first = +(state?.last?.kind === "people" ? state.last.first : state?.people?.first) || 1;
  // (against: what the one in focus is compared with; the pick becomes subject first, then those. 11-25, the rerun of
  // c009: told in the pick rule alone, the judgment still answered [1] for "how does it compare to the first?")
  const against = Array.isArray(o.against) ? o.against.map((x) => Math.trunc(+x)).filter((x) => Number.isInteger(x) && x > 0).slice(0, 4) : [];
  let pick = null, over = null;
  if (o.pick === "all") pick = "all";
  else if (Array.isArray(o.pick) || typeof o.pick === "number") {
    const p = [...new Set(arr(o.pick).map((x) => +x).filter((x) => Number.isInteger(x) && x !== 0).map((x) => x < 0 && n ? n + 1 + x : refers_to === "last_people" && first > 1 && x >= first && x < first + n ? x - first + 1 : x))].filter((x) => x >= 1 && (!n || x <= n));
    pick = p.length ? p : null;
    // a number past the end of the list they point at ("the sixth" with four on screen) is kept as that, not as nothing
    const asked = arr(o.pick).map((x) => +x).filter((x) => Number.isInteger(x) && x > n);
    const held = refers_to === "last_people" ? +(state?.last?.kind === "people" ? state.last.rest : state?.people?.rest) || 0 : 0;
    if (!pick && n && asked.length && refers_to !== "none") over = { asked: asked.slice(0, 3), n, ...held ? { rest: held } : {} };
  }
  if (refers_to === "none") pick = null;
  if (against.length && refers_to !== "none" && pick !== "all") {
    const fl = { last_people: "people", last_agenda: "agenda", last_paper: "paper" }[refers_to], fp = fl && state?.focus?.list === fl && Array.isArray(state.focus.pick) ? state.focus.pick : [];
    const own = Array.isArray(pick) ? pick.filter((x) => !against.includes(x)) : [], subj = own.length ? own : fp.filter((x) => !against.includes(x));
    if (subj.length) pick = [...new Set([...subj, ...against.filter((x) => !n || x <= n)])];
  }
  // (the conditions written flat, {"topic": …, "city": …}, are the add: 11-24, the conditions set, a new search's
  // filter_delta came back without the add wrapper and was read as empty, so nothing reached the search)
  const fd0 = o.filter_delta && typeof o.filter_delta === "object" && !Array.isArray(o.filter_delta) ? o.filter_delta : null;
  const fd = fd0 && !("add" in fd0) && !("drop" in fd0) && Object.keys(fd0).length ? { add: fd0 } : fd0;
  const filter_delta = (action === "refine" || action === "new_find") && fd ? { add: fd.add && typeof fd.add === "object" ? fd.add : {}, drop: arr(fd.drop && typeof fd.drop === "object" && !Array.isArray(fd.drop) ? Object.keys(fd.drop) : fd.drop).map((k) => s(k, 40)).filter(Boolean) } : null;
  const subtasks = (Array.isArray(o.subtasks) ? o.subtasks : []).map((t) => ({ action: ACTIONS.includes(t?.action) ? t.action : "", text: s(t?.text, 300), ...t?.action === "new_find" && t.filter_delta && typeof t.filter_delta === "object" ? { filter_delta: { add: t.filter_delta.add && typeof t.filter_delta.add === "object" ? t.filter_delta.add : {}, drop: [] } } : {} })).filter((t) => t.action && t.text).slice(0, 4);
  const sd0 = o.standing && typeof o.standing === "object" && !Array.isArray(o.standing) ? o.standing : null, sd1 = sd0 && !("add" in sd0) && !("drop" in sd0) && Object.keys(sd0).length ? { add: sd0 } : sd0;
  const sdAdd = sd1?.add && typeof sd1.add === "object" && !Array.isArray(sd1.add) ? sd1.add : {}, sdDrop = sd1 ? (sd1.drop && typeof sd1.drop === "object" && !Array.isArray(sd1.drop) ? sd1.drop : arr(sd1.drop).map((k) => s(k, 40)).filter(Boolean)) : [];
  const standing = sd1 && (hasConds(normFilters({ ...sdAdd, topic: "" })) || (Array.isArray(sdDrop) ? sdDrop.length : Object.keys(sdDrop).length)) ? { add: sdAdd, drop: sdDrop } : null;
  // (asking about a conflict stops a search and waits for an answer: behind STANDING_ASK, staging first; without it the
  // field is dropped and nothing is held)
  const sk = opts.ask ? standingOf(state?.standing) : null, standing_conflict = sk ? arr(o.standing_conflict).map((k) => s(k, 30)).filter((k) => { const v = sk[k]; return Array.isArray(v) ? v.length : !!v; }).slice(0, 4) : [];
  const recall_terms = [...new Set(arr(o.recall_terms).map((x) => s(x, 40)).filter((x) => x.length >= 2))].slice(0, 6), self_note = s(typeof o.self_note === "string" ? o.self_note : "", 240);
  const names = arr(o.names).map((x) => s(x, 60).replace(/^@/, "")).filter((x) => x.length >= 2).slice(0, 4);
  // the search rewritten into parts (FIND_STACK only: opts.dims), the top level's and each new_find subtask's
  const parts = opts.dims && ["new_find", "refine", "more"].includes(action) ? normParts(o.parts, opts.dims) : [];
  if (opts.dims) subtasks.forEach((t, i) => { const ps = t.action === "new_find" ? normParts(o.subtasks[i]?.parts, opts.dims) : []; if (ps.length) t.parts = ps; const ml = t.action === "new_find" ? s(o.subtasks[i]?.meal, 160) : ""; if (ml) t.meal = ml; const cu = t.action === "new_find" ? s(o.subtasks[i]?.cuisine, 120) : ""; if (cu) t.cuisine = cu; });
  // the meal's or the place's food and drink, or the asker's own diet (11-27, main: a condition of the meal, read by the
  // meal check against what each person states, never a condition on the people)
  const meal = opts.dims && ["new_find", "refine", "more"].includes(action) ? s(typeof o.meal === "string" ? o.meal : "", 160) : "";
  // its cuisine or dish only (never a need), for the taste lift (networking, q/meal-taste)
  const cuisine = meal && typeof o.cuisine === "string" ? s(o.cuisine, 120) : "";
  return { refers_to, action, pick, filter_delta, ...parts.length ? { parts } : {}, ...meal ? { meal } : {}, ...cuisine ? { cuisine } : {}, subtasks: subtasks.length > 1 ? subtasks : [], ...el ? { list: ln } : {}, ...names.length ? { names } : {}, ...over && !noback ? { over } : {}, ...noback ? { noback } : {}, ...standing_conflict.length ? { standing_conflict } : {}, ...(noback?.searched ? [...new Set([noback.searched, ...recall_terms])].slice(0, 6) : recall_terms).length ? { recall_terms: noback?.searched ? [...new Set([noback.searched, ...recall_terms])].slice(0, 6) : recall_terms } : {}, ...self_note ? { self_note } : {}, ...standing ? { standing } : {} };
}

// the parts as find reads them (≤4, keywords ≤6, dims only from the list asked with); none when there are none
export function normParts(x, dims) {
  if (!Array.isArray(x) || !Array.isArray(dims) || !dims.length) return [];
  return x.map((p) => ({ side: p?.side === "life" ? "life" : "work", text: s(p?.text, 200), dims: [...new Set(arr(p?.dims).map((d) => String(d || "").toLowerCase()).filter((d) => dims.includes(d)))].slice(0, 4), keywords: [...new Set(arr(p?.keywords).map((k) => s(k, 60)).filter(Boolean))].slice(0, 6), must: p?.must === true }))
    .filter((p) => p.text || p.keywords.length).slice(0, 4);
}

// the items a pick names: [{n, label, handle?}] from the list it refers to (handles when the state kept them)
export function picked(j, raw) {
  if (!j || !raw) return [];
  const key = j.refers_to === "last_people" ? "people" : j.refers_to === "last_agenda" ? "agenda" : j.refers_to === "last_paper" ? "paper" : null;
  const hl = raw.hist?.lists || [], el = j.refers_to === "earlier_people" && j.list >= 1 ? hl[hl.length - j.list] : null;
  if (!key && !el) return [];
  const src = el || (raw.last?.kind === key ? raw.last : raw[key]);
  const items = Array.isArray(src?.items) ? src.items : [];
  const all = items.map((i, k) => ({ n: k + 1, label: s(typeof i === "string" ? i : i?.label || i?.name || i?.handle, 160), handle: typeof i === "object" && i?.handle ? i.handle : null, id: typeof i === "object" && i?.id ? i.id : null }));
  if (j.pick === "all") return all;
  return (j.pick || []).map((n) => all[n - 1]).filter(Boolean);
}

// what the harness is told this turn: plain STATE lines that say whom they mean and which step fits
export function judgeLines(j, raw, opts = {}) {
  const me = opts.me || "";
  if (!j) return [];
  const lines = [], who = picked(j, raw), tag = (p) => p.handle ? `@${p.handle} (${p.label})` : `"${p.label}"`;
  const names = who.map((p) => `${p.n}. ${tag(p)}`).join(", ");
  const kind = j.refers_to === "earlier_people" ? "people" : j.refers_to.replace("last_", "");
  const filters = raw?.filters ? normFilters(raw.filters) : emptyFilters();
  if (who.length) lines.push(`Context reading (from what was last shown to them): with this message they mean ${j.pick === "all" ? "all" : "these"} of the ${kind === "paper" ? "papers" : kind === "agenda" ? "sessions" : "people"} ${j.refers_to === "earlier_people" ? "of an earlier list (not the one on screen now)" : "last shown"}: ${names}. Never ask which one, and never treat it as an answer to a suggestion card.`);
  const one = who.length === 1 ? who[0] : null;
  if (j.noback) lines.push(j.noback.searched ? `They mean the search ${j.noback.asked} before their latest one ("${j.noback.searched}"), whose people are no longer on any list here: read who was in it from the conversation's memory${j.noback.row ? ` (row ${j.noback.row})` : ""} given below and answer from that; if the memory does not show them, say so, and open or reach nobody by guess.` : `They counted back ${j.noback.asked} searches, but only ${j.noback.before} came before their latest one: say that, and ask which they mean, in one line; open or reach nobody.`);
  if (j.over) lines.push(`They pointed at number ${j.over.asked.join(", ")}, but the list they mean has only ${j.over.n}${j.over.rest ? ` (${j.over.rest} more fit the same search and were not shown yet: offer to show them)` : ""}: say so and ask which one they mean, in one line; open or reach nobody.`);
  // the conditions they set for every search: the search holds them (findArgs); the answer says they were applied
  const sf = standingAfter(raw?.standing, j);
  // (a request that runs against a rule set earlier: one short question, the search waits. 11-25, the user: "学会找用户
  // 澄清 … 但如果用户松口，再继续推")
  if (j.standing_conflict?.length && sf) { const said = raw?.standing_said || {}; lines.push(`What they ask for now runs against a rule they set earlier for every search: ${j.standing_conflict.map((k) => `${k}${said[k]?.words ? ` (their words: "${s(said[k].words, 120)}")` : ""}`).join("; ")}. Ask them in one short line whether it still holds for this search, naming the rule; run no search this turn. Their answer runs it.`); }
  // (each named with their own words and when they were said, never "your rules": 11-28 walk 2.2, the user was told
  // "under your rules (not your own organisation)" for a condition they did not remember setting)
  if (sf && (j.action === "new_find" || j.subtasks.some((t) => t.action === "new_find"))) { const said = raw?.standing_said || {}, when = (t) => t ? new Date(t).toISOString().slice(0, 10) : "", words = Object.entries(said).filter(([, v]) => v?.words).map(([k, v]) => `${k}: "${s(v.words, 120)}"${v.at ? ` (${when(v.at)})` : ""}`); lines.push(`Conditions kept on this account for every search of people, still in force: ${needOf(sf)}.${words.length ? ` Where they came from, their own words: ${words.join("; ")}.` : " Their words for them are not on record."} This search is run with them (find_people adds them, no need to write them into need). When the answer mentions them, name each one as what it is, with their words and the day when on record (e.g. leaving out your own organisation, as you said on 11-25: "…"), or else as a condition kept on this account that they can lift; never "your rules" or "the rules you set" without saying which.`); }
  switch (j.action) {
    case "recall":
      lines.push("They ask about this conversation itself (what they said or decided, whom they opened and in what order, how many, whom a request went to, what was shown or told to them before). Answer it yourself in say, from the session record in STATE and the record of the conversation; ask no person's agent and run no search for it. What the record does not hold, say you do not have, without guessing.");
      break;
    case "select":
      if (kind === "people" && who.length) lines.push(one ? `They want that person in detail: ask_person ${one.handle ? `{handle: "${one.handle}"}` : `for ${tag(one)}`} with what they ask (who they are and their work when they ask nothing more).` : `They want those people in detail: ask_people with their handles.`);
      else if (who.length) lines.push(`They want ${one ? "that item" : "those items"} in detail: ask the preset agent that gave the list, naming ${one ? "it" : "them"} in facts.`);
      break;
    case "agenda":
    case "papers":
      if ((kind === "agenda" || kind === "paper") && j.refers_to !== "none") lines.push(`It is a follow-up on the ${kind === "paper" ? "papers" : "sessions"} last shown${who.length ? ` (${who.map((p) => `${p.n}. "${p.label}"`).join("; ")})` : ""}: ask the preset agent that gave them, with the item${who.length === 1 ? "" : "s"} written out in facts (its title as shown), never by number alone. "What time?" or "where?" right after them is about them, not about now or here.`);
      if (kind === "people" && who.length && j.action === "papers") lines.push(`They ask about the paper(s) of ${who.map(tag).join(", ")}: the papers preset agent, with the person's full name in facts${one?.handle ? `, or ask_person {handle: "${one.handle}"} when it is about their own account of it` : ""}.`);
      if (kind === "people" && who.length && j.action === "agenda") lines.push(`They ask about sessions of ${who.map(tag).join(", ")}: the agenda preset agent, with the person's full name in facts.`);
      if (kind === "people" && !who.length) lines.push(`It is about the people shown and a ${j.action === "papers" ? "paper" : "session"}: when they ask who of these people is behind one they name (speaks, organises, wrote it), read it from the programme: its id (programme {q: its name} when STATE has no id for it), then programme {related: "people", id, handles: the handles of the people shown}, and say who or that none is. No new people search for this.`);
      break;
    case "refine": {
      const need = needOf(underStanding(refined(filters, j), standingAfter(raw?.standing, j)));
      lines.push(`They are changing the conditions of the people search just shown. Every earlier condition stays unless they lifted it. Call find_people {need: ${JSON.stringify(need)}} (without more): this need already holds the earlier conditions and the new one; keep all of it.`);
      break;
    }
    case "more":
      lines.push("They want further people for the same search just shown, nothing changed: find_people with the same need and more: true. Not show_more: that is only for suggestions the network pushed.");
      break;
    case "knock":
      if (kind === "people" && who.length) lines.push(`They want to meet ${one ? "that person" : "each of those people"}: knock once for each (${who.map(tag).join(", ")}), with their own words as the note when they gave any.${me ? ` Never to themselves (@${me}).` : ""}`);
      break;
    case "new_find":
      if ((kind === "agenda" || kind === "paper") && j.refers_to !== "none") {
        const src = raw?.last?.kind === kind ? raw.last : raw?.[kind], about = (who.length ? who.map((p) => p.label) : (src?.items || []).map((i) => s(typeof i === "string" ? i : i?.label, 160))).filter(Boolean).slice(0, 4);
        lines.push(`They want people in the network around the ${kind === "paper" ? "paper(s)" : "session(s)"} last shown${about.length ? ` (${about.map((x) => `"${x}"`).join(", ")})` : ""}: find_people with a need that names that subject in full. The preset agent holds no attendee list; never send this to it.`);
      }
      break;
    case "settings":
      lines.push("It is about their own card, data or the service: adding something about themselves is setup_add; taking something off or changing what is there is done on their review page (setup_finish gives the link: say that it is changed there), and seeing their card is that page too; a question about what others see or what a request sends is about_service, answered in words. Never run a people search for it, never ask their own agent, and never say something was removed or changed.");
      break;
    case "ask_fact":
      lines.push("A fact about the venue or the logistics (wifi, food, coffee, lunch, the address, getting there, registration and badges, visas and invitation letters, streaming): welcome {which: \"guide\", city: the venue's city} holds this event's own facts. Read it and answer from it with its links; when it lists the item as not published yet, say that. Never say you do not know before reading it.");
      break;
    case "queue":
      lines.push("They plainly ask what the network has waiting for them: show_waiting (requests and unanswered suggestions) or show_more (the next suggestions).");
      break;
    default:
  }
  const sent = raw?.last?.kind === "knock" ? (raw.last.items || []).map((i) => s(typeof i === "string" ? i : i?.label || i?.handle, 80)).filter(Boolean) : [];
  const sentTo = raw?.last?.kind === "knock" ? (raw.last.items || []).map((i) => typeof i === "object" && i?.handle ? `@${i.handle} (${s(i.label, 80)})` : s(typeof i === "string" ? i : i?.label, 80)).filter(Boolean) : [];
  if (j.action === "knock_status" && j.refers_to === "last_knock") lines.push(`It is about the request to meet that was just sent${sent.length ? ` to ${sent.join(", ")}` : ""}: say, naming ${sent.length > 1 ? "them" : "the person"}, that it is sent and waiting for their yes, and that you will tell them the moment the person answers. No tool is needed; never answer it with what is waiting for them.`);
  else if (j.action === "knock_status") lines.push("It is about requests to meet: one sent earlier (say where it stands from STATE and the record, and that they are told when the other person answers), or who asked to meet them (show_waiting only for that).");
  // more words for the person a request went to (11-23, end to end: "tell her I'm free Tuesday afternoon" was answered
  // "I passed that on to Antonia", a name from nowhere and no call made)
  else if (j.action === "knock" && j.refers_to === "last_knock") lines.push(sentTo.length ? `They have more words for the person the request just went to, ${sentTo.join(", ")}: send them with knock {to, note: their words} (tell when STATE says they are connected). Say it was passed on only when the tool's result says so.` : "They have words for someone a request went to, but which person is not known from what was shown: ask who in one short line. Never name anyone who is not in STATE or the record.");
  else if (j.action !== "queue" && j.action !== "cards") lines.push("They did not ask for the suggestions waiting for them: no show_more, show_waiting or answer_cards this turn.");
  if (j.subtasks.length > 1) lines.push(opts.exits ? `Their message holds ${j.subtasks.length} separate things: ${j.subtasks.map((t, i) => `(${i + 1}) ${t.text}`).join(" ")} Do every one of them in this turn, in that order. One call for each: the calls that answer them directly (ask_person, ask_people, find_people) may stand several in one JSON and run in the order written; a part that needs your own words gets its call first and its answer in say.` : `Their message holds ${j.subtasks.length} separate things: ${j.subtasks.map((t, i) => `(${i + 1}) ${t.text}`).join(" ")} Do every one of them in this turn, in that order. A call that hands the turn over (ask_person, ask_people, find_people) comes last: first run the other calls, then in the next JSON write in say what the other parts need, and make the hand-over call in that same JSON.`);
  return lines;
}

// Jev's part (11-23, the user: "jev不就是预判断么"): one typed question added to the intent call it already makes, so no
// second model and no wait: which thing on their screen does the newest message point at? Asked only when a list is
// on their screen. pointsRead turns a sure answer into the STATE line that names the item; an unsure one says nothing.
// Asked about ONE list: the one shown last (else the people shown earlier). Measured on the labelled set through
// bio-proxy's Jev (11-23, 532 turns with a list on screen, about 170 ms a call): asking about every list on the screen
// made it name the wrong list (81% right when it named an item); the last one only: 93% right, 79% of the turns that
// name an item found. Which of two lists is meant stays with the judgment that runs beside the harness.
export function pointsQuestions(raw) {
  const q = pointsQuestion(raw);
  return q ? [q] : [];
}
export function pointsBest(pqs, answers) {
  const got = pqs.map((pq) => pointsRead(pq, answers?.[`points_${pq.key}`]?.probabilities)).filter(Boolean);
  const named = got.filter((g) => g.pick.length).sort((a, b) => b.p - a.p);
  return named[0] || got[0] || null;
}
export function pointsQuestion(raw, only = null) {
  const st = normState(raw);
  const key = only ? (st.last.kind === only || st[only] ? only : null) : ["people", "agenda", "paper"].find((k) => st.last.kind === k) || ["people", "agenda", "paper"].find((k) => st[k]);
  if (!key) return null;
  const l = st.last.kind === key ? st.last : st[key], items = l.items.slice(0, 8), noun = key === "people" ? "people" : key === "paper" ? "papers" : "sessions";
  const src = raw?.last?.kind === key ? raw.last : raw?.[key];
  const criteria = { none: `The message stands on its own, or is about something else than the ${noun} listed.`, whole: `It is about the listed ${noun} as a group without singling any out: changing the conditions of that search, wanting more of the same, or asking which of them fit something.`, all: `It means every one of the listed ${noun} (all of them, 都, both).` };
  items.forEach((x, i) => { criteria[`item_${i + 1}`] = `It means number ${i + 1} of the list (${x}): by its number, its place (first, last), its name or a description that fits only it.`; });
  const fp = st.focus?.list === key ? st.focus.pick.filter((n) => n <= items.length) : [];
  if (fp.length) criteria.focus = `It points without a number at the one last picked or talked about (number ${fp.join(", ")}): her, him, 他, that one, ok knock.`;
  return { key, noun, items, focus: fp, shown: `${noun}: ${items.map((x, i) => `${i + 1}. ${x}`).join("; ")}`.slice(0, 900), handles: items.map((_, i) => (typeof src?.items?.[i] === "object" && src.items[i]?.handle) || null), question: { type: "choice", instructions: `The ${noun} shown to them are listed in shown_${key}, numbered in screen order. Which of them does the newest message point at?`, criteria } };
}
export function pointsRead(pq, probabilities) {
  // two answers that name the same item are one reading ("her" with number 2 in focus: focus and item_2)
  const pickOf = (k) => k === "all" ? pq.items.map((_, i) => i + 1) : k === "focus" ? pq.focus : k.startsWith("item_") ? [+k.slice(5)] : [];
  const sum = new Map();
  for (const [k, v] of Object.entries(probabilities || {})) { const pk = pickOf(k), id = pk.length && k !== "all" ? `pick:${pk.join(",")}` : k, e = sum.get(id); if (!e || v > e.top) sum.set(id, { k, p: (e?.p || 0) + v, top: v }); else e.p += v; }
  const pr = [...sum.values()].sort((a, b) => b.p - a.p);
  if (!pr.length) return null;
  const k = pr[0].k, p = Math.min(1, pr[0].p), p2 = pr[1]?.p || 0;
  if (!(p >= 0.6 && p - p2 >= 0.25) || k === "none") return null;
  const pick = pickOf(k);
  const tag = (n) => `${n}. ${pq.handles[n - 1] ? `@${pq.handles[n - 1]} ` : ""}(${pq.items[n - 1]})`;
  const line = k === "whole"
    ? `Reading of what their message points at (Jev, ${p.toFixed(2)}): the ${pq.noun} last shown, as a group. It is a follow-up on that list, not a new subject and not an answer to a suggestion card.`
    : pick.length ? `Reading of what their message points at (Jev, ${p.toFixed(2)}): ${k === "all" ? "all" : "this one"} of the ${pq.noun} last shown: ${pick.map(tag).join(", ")}. Do not ask which, and it is not an answer to a suggestion card. What to do with ${pick.length > 1 ? "them" : "that one"} is what their words ask: with nothing more said it is to tell them about ${pick.length > 1 ? "those" : "that"} ${pq.key === "people" ? (pick.length > 1 ? "people" : "person") : "item"}; meeting them only when they say so.` : "";
  return line ? { k, p, list: pq.key, pick, line } : null;
}

// What the code knows without any model, as STATE lines for the harness: the lists on their screen in order, who is in
// focus, the conditions in force, and the standing rules. These go in every turn at no wait; the judgment itself runs
// beside the harness and is used when a tool is about to run (11-23, the user: "我不需要变慢").
export function stateLines(raw, opts = {}) {
  // every session or paper on their screen is written with its id (opts.ids; 11-24, the graph set: the id of a single
  // session shown was in the state but not in these lines, so the model passed its title as id and spent two steps)
  const idOf = (k, i) => { const src = raw?.last?.kind === k ? raw.last : raw?.[k], it = src?.items?.[i]; return opts.ids && it && typeof it === "object" && it.id && !it.handle ? `[id ${it.id}] ` : ""; };
  const st = normState(raw), out = [], num = (l, k) => l.items.map((x, i) => `${i + 1}. ${k ? idOf(k, i) : ""}${x}`).join("; ");
  const lists = [["people", "people"], ["agenda", "sessions"], ["paper", "papers"]].map(([k, w]) => [k, w, st.last.kind === k ? st.last : st[k]]).filter((x) => x[2]?.items?.length);
  for (const [k, w, l] of lists) if (k !== "people") out.push(`${st.last.kind === k ? "Last shown to them" : "Shown to them earlier and still on their screen"}: ${w}, in this order: ${num(l, k)}. A number, "the first", "the last one" or a description of one means that item, and a short question right after them ("what time?", "where?", "who speaks?") is about them, never about the time or place now: ask the preset agent that gave them, with the item written out in facts.`);
  if (lists.some((x) => x[0] === "people")) out.push(`The people of the last people search are numbered as they stand on the screen: a number, "the second", "the last one", "the one from Oxford", "all of them" mean those people (never a suggestion card, and never a reason to ask which one). Pointing at one of them with nothing more ("the second one", "第一个") asks about that person: tell them about that person (ask_person). It is a request to meet (knock) only when they say they want to meet, be introduced or knock; and it is never a wish for more people.${st.last.kind !== "people" ? " They are still on their screen after what came since: \"back to those people\" means them." : ""}`);
  if (st.focus) { const l = st.last.kind === st.focus.list ? st.last : st[st.focus.list], who = st.focus.pick.map((n) => l?.items?.[n - 1] ? `${n}. ${l.items[n - 1]}` : "").filter(Boolean); if (who.length) out.push(`In focus (picked or answered about last): ${who.join("; ")}. Words that point without a number ("her", "him", "他", "that one", "ok, knock", "那就认识一下") mean ${who.length > 1 ? "these" : "this one"}.`); }
  const f = st.filters, need = needOf(f);
  if (need && (st.last.kind === "people" || st.people)) out.push(`Conditions of that people search in force now: ${need}. When they change one (only Sydney, not students, more senior, 不要学生), search again with every condition that still holds plus the new one in need, without more; never drop an earlier condition they did not lift.`);
  if (lists.length) out.push("show_more, show_waiting and answer_cards are only for suggestions and requests the network pushed to them (listed above as suggestion cards or requests). A follow-up on a list they asked for (more, the second, all of them, only Sydney, yes) is never those. find_people with more: true is ONLY for a plain wish for further people of the very same search (more, 还有吗, anyone else): never for a number, for 'all of them', for a changed condition, for a new question, or for a search they ask again later.");
  if (st.last_message_parts) out.push(`Their previous message held several things: ${st.last_message_parts.map((t, i) => `(${i + 1}) ${t}`).join(" ")}`);
  const ses = sessionOf(raw?.hist, raw?.people);
  if (ses) out.push(`Session record (this conversation so far)${ses.opened ? `: people they opened, in order: ${ses.opened.map((x, i) => `${i + 1}. ${x}`).join("; ")} (opened ${ses.opened_times} times in all, ${ses.opened_count} different people${ses.opened_times > ses.opened.length ? `; only the last ${ses.opened.length} are listed` : ""})` : ""}${ses.chose ? `; sessions or papers they chose: ${ses.chose.join("; ")}` : ""}${ses.knocked ? `; requests to meet sent, in order: ${ses.knocked.map((x, i) => `${i + 1}. ${x}`).join("; ")}` : ""}${ses.earlier_people ? `; earlier lists of people, counted back from the one on screen: ${ses.earlier_people.map((l) => `list ${l.list}${l.search_no ? `, their search no. ${l.search_no} from the start` : ""}${l.searched ? ` (${l.searched})` : ""}: ${l.people.map((x, i) => `${i + 1}. ${x}`).join(", ")}`).join(" | ")}` : ""}. A question about the conversation itself (who was first, how many, whom did I ask to meet, the list before this one) is answered from this, by you, never by a person's agent.`.slice(0, 5000));
  out.push("Never say you sent, passed on or told someone something, or that a request went out, unless a tool result in this very turn says so; and never name a person who is not in STATE, the people in reach or the record. When their words are for someone (\"tell her …\") and it is not clear who, ask who in one short line.");
  // (two questions, kept apart: 11-25, the graph run on e5829e6. "组织者里有网络里的人吗？" after an agenda answer, no people
  // on screen: this line spoke only of "the people shown" and their handles, so the call carried the handles the model
  // could see, the preset agents and archives or the whole roster, and everyone behind the session was filtered out)
  const hasPeople = lists.some((x) => x[0] === "people");
  if (hasPeople || [raw?.last, raw?.agenda, raw?.paper].some((l) => (l?.items || []).some((i) => i && typeof i === "object" && i.id))) out.push(`Who behind a session or paper they name (its organisers, speakers, authors) is in the network: find it first when its id is not in STATE (programme {q: its name}), then programme {related: "people", id} with no handles (role: "organiser", "speaker" or "author" when they ask about only one of these); say who with their role, or plainly that none is.${hasPeople ? ` Only when they ask which of the people shown to them is behind it: the same call with handles: the handles of those people, and say who, or plainly that none of them is.` : ""} `);
  if ([raw?.last, raw?.agenda, raw?.paper].some((l) => (l?.items || []).some((i) => i && typeof i === "object" && i.id))) out.push("The people of a session or paper that was shown (its speakers, organisers or authors; who of them is in this network; who of a grid of people is in it) are read from the programme by the item's id: programme {related: \"people\", id: that id, handles?: the grid's handles}. A session's or paper's facts are never asked of a person's own agent.");
  out.push("Their own card: the chat can add to it (setup_add). Taking something off, changing what is there or seeing the card is done on their review page: give its link (setup_finish) and say it is done there. Never say that something was removed or changed.");
  out.push(opts.exits ? "A message that holds several separate things (add this to my stack and find people; a privacy question and a search) is answered in full in this turn, one call for each thing. The calls that answer them directly (ask_person, ask_people, find_people) may stand several in one JSON, each for its own part, and run in the order written; a part that needs your own words (a question about the service, something added to their card) gets its call first and its answer in say." : "A message that holds several separate things (add this to my stack and find people; a privacy question and a search) is answered in full in this turn: run the calls that do not hand the turn over first, then in the next JSON say what those parts need and make the hand-over call (ask_person, ask_people, find_people) in that same JSON.");
  return out;
}

// the harness answered in words where the judgment says something was to be done with what is on their screen: the
// words it is told once, to act (null: its answer stands)
// The original turns a question about the conversation is about (11-24, the user: "压缩有没有以保留重要行动和网络节点的方式，
// 能够再次连接到完整上下文加强recall的表现"): the session record is the index, the transcript (table items) the full
// context. want: which rows to read for a judgment (the rows its record entries point at, and its search words);
// render: those rows as the model reads them, whole when short, the passages around the words when long.
export function recallWant(j, raw) {
  if (!j || !raw?.hist) return null;
  const h = raw.hist, ids = new Set();
  if (j.action === "recall") { for (const c of h.chose || []) if (c.t) ids.add(c.t); for (const k of h.knocked || []) if (k.t) ids.add(k.t); }
  if (j.refers_to === "earlier_people" && j.list) { const l = (h.lists || [])[(h.lists || []).length - j.list]; if (l?.t) ids.add(l.t); }
  const terms = j.recall_terms || [];
  return ids.size || terms.length ? { ids: [...ids].slice(-12), terms } : null;
}
export function recallRender(rows, terms = [], max = 8000) {
  const low = terms.map((t) => String(t).toLowerCase()).filter(Boolean), out = [];
  let total = 0;
  for (const r of rows) {
    const t = String(r.text || ""), who = r.role === "user" ? "Them" : r.role === "tool" ? `(tool ${r.who})` : r.who && r.who !== "net" && r.who !== "find" ? `@${r.who}` : "You";
    let body = t;
    if (t.length > 1600) {
      // a long row (a pasted CV, notes): the passages around each word, else its head
      const tl = t.toLowerCase(), spans = [];
      for (const w of low) { let k = tl.indexOf(w), n = 0; while (k >= 0 && n < 2) { spans.push([Math.max(0, k - 400), Math.min(t.length, k + w.length + 500)]); k = tl.indexOf(w, k + w.length); n++; } }
      spans.sort((a, b) => a[0] - b[0]);
      const merged = []; for (const sp of spans) { const m = merged[merged.length - 1]; if (m && sp[0] <= m[1]) m[1] = Math.max(m[1], sp[1]); else merged.push([...sp]); }
      body = merged.length ? merged.slice(0, 4).map(([a, b]) => `${a > 0 ? "… " : ""}${t.slice(a, b)}${b < t.length ? " …" : ""}`).join("\n[…]\n") : `${t.slice(0, 1200)} … [cut]`;
    }
    const line = `[row ${r.id}] ${who}: ${body}`;
    if (total + line.length > max) { if (!out.length) out.push(line.slice(0, max)); break; }
    out.push(line); total += line.length;
  }
  return out.join("\n");
}
export function nudgeOf(j, raw, opts = {}) {
  if (!j) return null;
  const onList = ["last_agenda", "last_paper"].includes(j.refers_to) && ["agenda", "papers", "select"].includes(j.action);
  const due = ["select", "knock", "refine", "more"].includes(j.action) && j.refers_to !== "none" && j.refers_to !== "last_knock" && (j.action === "refine" || j.action === "more" || picked(j, raw).length) || j.action === "knock" && j.refers_to === "last_knock" || j.subtasks.length > 1 || onList || j.action === "ask_fact" || j.action === "settings";
  if (!due) return null;
  return `Before this goes out: read against what was last shown to them, their message asks for something to be done.\n${judgeLines(j, raw, opts).join("\n")}\nDo it now with the tools; say something only if a tool cannot do it.`;
}

// The session record's own counts, for the read-back of a question about the conversation (11-24, the long run: "how many
// people have I opened?" was answered rightly from the record in the first step, then the read-back's 14 turns about
// "opened" were put in front of the model and it answered about two of them instead). Exact, kept by the code.
export function sessionCounts(h) {
  const ses = sessionOf(h);
  if (!ses) return "";
  const n = [ses.opened_count ? `${ses.opened_count} different people opened (${ses.opened_times} opens in all)` : "", ses.knocked?.length ? `${ses.knocked.length} request(s) to meet sent` : "", +h?.searches ? `${+h.searches + 1} searches of people` : "", ses.chose?.length ? `${ses.chose.length} session(s) or paper(s) chosen` : ""].filter(Boolean);
  return n.length ? `THE SESSION RECORD'S COUNTS (exact, for any "how many" or "how often"; the turns below are only some of the conversation and are never counted): ${n.join("; ")}.` : "";
}

// An open of a person of an earlier list that the first step aimed at someone else (it runs beside the judgment and
// reads the number on the screen): not run, and said back, so the next step asks the person meant with a question
// written for them. (Swapping the handle under the question left the other person's question, or their bare words:
// 11-24, "回到两次搜索之前那批人里的第四个" reached a person's agent as its question and came back as one character.)
export function retarget(j, raw, tool, args = {}) {
  if (!j || tool !== "ask_person" || j.refers_to !== "earlier_people" || !["select", "papers", "agenda"].includes(j.action)) return null;
  const who = picked(j, raw).filter((p) => p.handle);
  if (who.length !== 1) return null;
  const named = String(args.handle || "").replace(/^@/, "").toLowerCase();
  if (!named || named === String(who[0].handle).toLowerCase()) return null;
  const l = (raw?.hist?.lists || [])[(raw?.hist?.lists || []).length - j.list];
  return `not run: that is not who they pointed at. They mean number ${who[0].n} of an earlier list${l?.query ? ` (the search for "${s(l.query, 120)}")` : ""}, not of the one on screen: @${who[0].handle} (${who[0].label}). Call ask_person {handle: "${who[0].handle}"} with what they ask about that person (who they are and their work when they ask nothing more).`;
}

// "How am I connected to X?" (11-25, testing's graph runs, own voice: 4 of 24). The first step read the tie from the
// programme (between) and, beside it, handed the question to a person's agent: the asker's own (it answered "I'm also in
// Montreal…" as the asker), the other person's ("Jianing 和我…") or both. A person's agent does not hold the graph and
// speaks as itself, and its answer took the place of the programme's. So in a step that reads a tie, a hand-over to a
// person's agent is not run; the next step says the tie from the result.
export const TIE_HELD = "not run: how these two are tied (papers together, who links them, what they share) is what the programme's between result in this same step says. Say it yourself in say, from that result: the asker is \"you\", the other person is named, and nothing is said in anyone's own voice. A person's agent does not know the graph. Only if their message also asks something that person alone can answer, ask them after the tie has been said.";
export function holdForTie(calls, tool) {
  return ["ask_person", "ask_people"].includes(tool) && (calls || []).some((c) => c?.tool === "programme" && Array.isArray(c.args?.between));
}

// programme {related: "people", handles}: handles narrow the answer to the people shown to them and to nobody else.
// A call whose handles are not people on their screen (agents of the event, archives, the roster) is the open question,
// who behind it is in the network at all, and runs without them.
export function relatedArgs(args = {}, raw) {
  if (!args.related || !Array.isArray(args.handles)) return args;
  const cur = raw?.last?.kind === "people" ? raw.last : raw?.people, shown = new Set((cur?.items || []).map((i) => String(i?.handle || "").toLowerCase()).filter(Boolean));
  const keep = args.handles.map((h) => String(h || "").replace(/^@/, "").toLowerCase()).filter((h) => shown.has(h));
  const { handles, ...rest } = args;
  return keep.length ? { ...rest, handles: keep } : rest;
}

// a call aimed at another person of the list than the one they picked: the picked one (only for a single pick whose
// handle the state kept, and only when the call names someone else from that same list)
export function fixTarget(j, raw, tool, args = {}, opts = {}) {
  if (!j || !["ask_person", "knock"].includes(tool) || !["select", "knock", "papers", "agenda"].includes(j.action) || !["last_people", "earlier_people"].includes(j.refers_to)) return args;
  const who = picked(j, raw).filter((p) => p.handle);
  if (who.length !== 1) return args;
  const key = tool === "knock" ? "to" : "handle", named = String(args[key] || "").replace(/^@/, "").toLowerCase();
  // a person of an earlier list. An earlier list is read only when their own words say so and stand in the message
  // (list_words, parseJudge), so the judged person is who they pointed at. The first step runs beside the judgment and
  // has not read it: it mostly opens that number on the list on screen (11-24, the long run: 9 of 15 "go back 2
  // searches, the fourth" opened the fourth on screen while the judgment had the right list and person). Until
  // list_words there were two rules here that kept a named person who stood at that position on screen; they were for
  // judgments that read an old list where none was meant, which no longer reach this point.
  if (j.refers_to === "earlier_people") {
    const want = String(who[0].handle).toLowerCase();
    if (!named) return { ...args, [key]: who[0].handle };
    if (named === want) return args;
    const { facts, ...rest } = args;
    return { ...rest, [key]: who[0].handle, ...tool === "ask_person" && opts.text ? { question: s(opts.text, 600) } : {} };
  }
  const src = raw?.last?.kind === "people" ? raw.last : raw?.people, inList = (src?.items || []).some((i) => i?.handle && String(i.handle).toLowerCase() === named);
  return inList && named !== String(who[0].handle).toLowerCase() ? { ...args, [key]: who[0].handle } : args;
}

// A person named in the message comes first (11-23, a long-conversation test: "knock 一下 simmira" went to the person
// in focus on the last grid): named = the handles the message names, matched against the directory by the caller.
// Someone named who is on the list is that item; someone named who is not on it takes the pick off the list.
export function namedFirst(j, raw, named = []) {
  if (!j || !named.length || !["last_people"].includes(j.refers_to) && j.pick == null) return j;
  const src = raw?.last?.kind === "people" ? raw.last : raw?.people, hs = (src?.items || []).map((i) => typeof i === "object" && i?.handle ? String(i.handle).toLowerCase() : "");
  const nm = named.map((h) => String(h).toLowerCase()), on = nm.map((h) => hs.indexOf(h) + 1).filter((n) => n > 0);
  if (on.length === nm.length) return j.refers_to === "last_people" ? { ...j, pick: [...new Set(on)].sort((a, b) => a - b) } : j;
  return { ...j, refers_to: "none", pick: null };
}
// the same for Jev's pointing: a name of someone outside the list silences it
export function pointsNamed(pts, raw, named = []) {
  if (!pts || !named.length || pts.list !== "people") return pts;
  const src = raw?.last?.kind === "people" ? raw.last : raw?.people, hs = new Set((src?.items || []).map((i) => typeof i === "object" && i?.handle ? String(i.handle).toLowerCase() : ""));
  return named.every((h) => hs.has(String(h).toLowerCase())) ? pts : null;
}

// a tool the judgment rules out this turn: the words the harness gets back instead of running it (null: run it)
// A request to meet goes only when the judgment says this message asks for one ("not run: they did not ask to meet anyone"
// below). Without a judgment (it timed out) nothing said so, and a request went anyway: now none goes, and they are asked
// to confirm whom (11-27, main on Summon: "the agent proposes and the owner confirms")
export const KNOCK_UNCHOSEN = "not run: in this message they did not ask to meet anyone they chose (looking for people, asking around or planning something is not a request to meet). Show or name the people you would suggest in say, and ask which of them, if any, they want a request sent to; a request goes only to people they name, pick or confirm.";
export function judgeBlocks(j, tool, args = {}, opts = {}) {
  if (tool === "knock" && !j) return KNOCK_UNCHOSEN;
  if (!j) return null;
  // words about a request just sent are not a question for what waits for them, nor for their own agent
  if (tool === "show_waiting" && j.refers_to === "last_knock") return "not run: they speak about the request to meet that was just sent, not about what waits for them.";
  if (tool === "ask_person" && opts.me && String(args.handle || "").replace(/^@/, "").toLowerCase() === String(opts.me).toLowerCase() && ["knock", "knock_status", "queue", "cards", "chitchat", "ask_fact"].includes(j.action)) return "not run: this is not a question for their own agent.";
  // a number the list does not have picks nobody (11-24, smoke: "第六个" with four cards on screen opened number 4)
  if (j.standing_conflict?.length && tool === "find_people") return `not run: this search runs against a rule they set earlier (${j.standing_conflict.join(", ")}). Ask them in one short line whether it still holds; their answer runs the search.`;
  if (j.noback && !j.noback.searched && ["ask_person", "ask_people", "knock", "find_people"].includes(tool)) return `not run: they counted back ${j.noback.asked} searches and only ${j.noback.before} came before their latest one. Say that and ask which they mean; never take the oldest or the nearest one for it.`;
  if (j.over && ["ask_person", "ask_people", "knock"].includes(tool)) return `not run: they pointed at number ${j.over.asked.join(", ")}, and the list they mean has only ${j.over.n}. Say that only ${j.over.n} were shown${j.over.rest ? `, that ${j.over.rest} more fit the same search and were not shown yet, and offer to show those` : ""}, and ask which one they mean; never pick one for them.`;
  // a call that reaches a person goes to the person they named, or to nobody (11-24, the long run: "帮我 knock 一下 simmira",
  // nobody of that name in reach, and the request went to another, real person): when the message names people and the
  // call's target is none of them, it does not run
  // an @handle they typed is that account, matched exactly, never by a part of a name (11-30: "@peng" went in as "yipeng",
  // which this rule let through because "yipeng" contains "peng", and was asked which of four Yi Pengs)
  if (opts.wrote?.length && ["knock", "tell", "share_contact", "withdraw", "block"].includes(tool)) {
    const h = String(args.to || args.handle || "").replace(/^@/, "").toLowerCase();
    if (h && !opts.wrote.includes(h)) return `not run: they wrote ${opts.wrote.map((x) => "@" + x).join(", ")}, and this call names "${h}". Pass the @handle exactly as they wrote it; STATE says who it is and where they stand with them.`;
  }
  if (opts.named && j.names?.length && ["knock", "tell", "share_contact"].includes(tool)) {
    const h = String(args.to || args.handle || "").replace(/^@/, "").toLowerCase(), pn = String(opts.nameOf?.(h) || "").toLowerCase();
    const flat = (x) => String(x).toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g, "");
    const hit = (n) => { const f = flat(n), toks = String(n).toLowerCase().split(/\s+/).filter((t) => t.length >= 2); return !!f && (flat(h) === f || (f.length >= 4 && (flat(h).includes(f) || f.includes(flat(h)) && flat(h).length >= 4)) || (!!pn && (flat(pn) === f || toks.length > 0 && toks.every((t) => pn.includes(t))))); };
    if (h && !j.names.some(hit)) return `not run: they named ${j.names.join(", ")}, and this call would reach someone else (@${h}). A request or a message goes only to the person they named. If ${j.names.length > 1 ? "they are" : "that person is"} not among the people in reach, say so plainly and ask for the full name or @handle; never choose another person for them.`;
  }
  // a question about the conversation itself is answered by the network from its record, whoever has the focus
  if (j.action === "recall" && !j.subtasks.length && ["ask_person", "ask_people", "find_people", "knock"].includes(tool)) return "not run: they ask about this conversation itself; answer in say from the session record in STATE.";
  const queueTool = tool === "show_more" && !(Array.isArray(args.ids) && args.ids.length) || tool === "show_waiting";
  // (a question about requests to meet, with no one picked, may read what waits: show_waiting lists who asked for them)
  if (tool === "show_waiting" && j.action === "knock_status" && j.refers_to !== "last_knock") return null;
  if (queueTool && j.action !== "queue" && j.action !== "cards") return "not run: they did not ask for waiting suggestions. Their message is about what was last shown to them (see the context reading in STATE); do that instead.";
  if (tool === "answer_cards" && j.action !== "cards" && j.refers_to !== "last_card") return "not run: their message is not an answer to a suggestion card. It is about what was last shown to them (see the context reading in STATE); do that instead.";
  const parts = new Set([j.action, ...j.subtasks.map((t) => t.action)]);
  // further people of the same search only when that is what they asked (11-23, end to end: "the second one" and
  // "都想认识" were answered with the next page of an old search)
  // (a new or refined search called with more is simply run without it: findArgs)
  if (tool === "find_people" && args.more === true && !parts.has("more") && !parts.has("new_find") && !parts.has("refine")) return "not run: they did not ask for further people of the same search.";
  // no people search for a message that is about something else (remove karaoke, a venue fact, thanks, one person)
  if (tool === "find_people" && !["new_find", "refine", "more"].some((a) => parts.has(a)) && ["select", "knock", "settings", "chitchat", "queue", "cards"].includes(j.action)) return "not run: their message does not ask to look for people.";
  // a request to meet goes out only when they asked to meet (11-23, end to end: "第一个" and "teh 2nd one" sent one)
  if (tool === "knock" && !parts.has("knock")) return "not run: they did not ask to meet anyone with this message; a request to meet goes out only when they say so.";
  return null;
}

// a hand-over call held back in the first step, so the other parts of a several-part message are answered too
export const HANDOVER = new Set(["ask_person", "ask_people", "find_people"]);
// calls that put something in front of another person, or answer with the wrong thing when the reading is off: the
// judgment is waited for before one of these runs (the rest of a turn never waits for it)
export const RISKY = (c) => ["knock", "show_more", "show_waiting", "answer_cards", "tell", "tell_table"].includes(c?.tool) || c?.tool === "find_people";
export function holdHandover(j, step, calls, exits = false) {
  if (!j || j.subtasks.length < 2 || step !== 0) return false;
  const hand = calls.filter((c) => HANDOVER.has(c.tool)).length;
  // (also when it is the only call and nothing was said: the other parts would get no answer at all)
  // several exits side by side each answer their own part: nothing to hold
  if (exits && hand === calls.length && hand >= 2) return false;
  return hand > 0 && (hand < calls.length || !saidOf(calls));
}
const saidOf = (calls) => !!calls.said;
export function withSaid(calls, say) { const c = [...calls]; c.said = !!String(say || "").trim(); return c;
}
export const HELD = "not run yet: their message holds several things. First deal with the other part(s): run the calls they need (about_service for a question about the service or their data, setup_add for something about themselves, welcome for a venue fact) and write their answer in say; then repeat this call in that same JSON.";

// A question for a preset agent that leans on a list it gave: the items are written out for it in facts, the picked
// ones named (11-23, end to end: "the third one" reached the papers agent as words only, and it looked for "paper:1")
export function listFacts(j, raw, kindOf) {
  const k = kindOf === "papers" ? "paper" : kindOf === "agenda" ? "agenda" : null;
  if (!k) return "";
  const src = raw?.last?.kind === k ? raw.last : raw?.[k], items = (src?.items || []).map((i) => { const l = s(typeof i === "string" ? i : i?.label, 200); return l && typeof i === "object" && i.id ? `[id ${i.id}] ${l}` : l; }).filter(Boolean);
  if (!items.length) return "";
  const who = j && j.refers_to === `last_${k}` ? picked(j, raw) : [];
  return `Shown to them before, in this order: ${items.map((x, i) => `${i + 1}. ${x}`).join(" | ")}.${who.length ? ` With this message they mean: ${who.map((p) => `number ${p.n} (${p.id ? `id ${p.id}, look it up by that id; ` : ""}"${p.label}")`).join(", ")}.` : " A number or \"the first / last one\" in their message counts in this order."}`.slice(0, 2400);
}

// the find_people call as the rules want it: a refine runs on the merged conditions, "more" on the same need
// the conditions a first search states in its own message: its subject and whatever else it names; null when it names none
export function firstFilters(j, need = "") {
  if (!j?.filter_delta) return null;
  // the topic only as the judgment states it: with none (a social plan, "会说粤语的人去喝早茶" = language only), the search's
  // own words rank but are never checked as what everyone's work is about (11-27 live check: the whole sentence became
  // "their own work is about: 会说粤语的人,想一起去喝早茶" and nobody passed)
  const f = mergeFilters({ ...emptyFilters(), topic: "" }, { add: j.filter_delta.add || {}, drop: [] });
  return f.city || f.seniority || f.student || f.no_own_org || f.exclude.length || f.other.length ? f : null;
}

// o {at, of}: this call's place among the step's people searches (several when the message asks for different kinds of
// people at once). Each search takes the judgment's part in the same place; when the judgment holds fewer searches than the
// step makes, none of its topic is laid on these calls: each keeps its own need, under the standing rules only (11-27
// walk: "做 memory for agents 的研究者，还有在美洲做 forward deployed engineer 的人" made two calls, the judgment one topic,
// and both searched memory)
export function findArgs(j, raw, args = {}, o = {}) {
  if (!j) return args;
  if (o.of > 1) {
    const parts = j.subtasks.filter((t) => t.action === "new_find");
    if (parts.length >= o.of && o.at >= 0) j = { ...j, action: "new_find", filter_delta: parts[o.at].filter_delta || null, ...parts[o.at].parts?.length ? { parts: parts[o.at].parts } : { parts: undefined }, meal: parts[o.at].meal || undefined, cuisine: parts[o.at].cuisine || undefined, subtasks: [] };
    else { const st = standingAfter(raw?.standing, j); return { ...args, more: false, filters: st ? underStanding({ ...emptyFilters(), topic: s(args.need, 300) }, st) : undefined }; }
  }
  // (a single search with subtasks: the first new_find part's parts, when the top level has none)
  const ps = j.parts?.length ? j.parts : j.subtasks.find((t) => t.action === "new_find" && t.parts?.length)?.parts;
  if (ps?.length) args = { ...args, parts: ps };
  // the meal's food and drink (find's meal check reads args.meal; never a condition on the people)
  const meal = j.meal || j.subtasks.find((t) => t.action === "new_find" && t.meal)?.meal;
  if (meal) args = { ...args, meal };
  const cuisine = j.cuisine || j.subtasks.find((t) => t.action === "new_find" && t.cuisine)?.cuisine;
  if (cuisine) args = { ...args, cuisine };
  const a0 = findArgs0(j, raw, args), st = standingAfter(raw?.standing, j);
  // (11-25, the user: "学会在回复中带上此前的限制": the rules set earlier that this search runs under go with it by name,
  // so the line above the cards says they still apply; a search with none carries nothing)
  const kept = st && a0.filters ? needOf({ ...emptyFilters(), ...st, topic: "" }) : "";
  return kept ? { ...a0, kept: s(kept, 240) } : a0;
}
function findArgs0(j, raw, args = {}) {
  const filters = raw?.filters ? normFilters(raw.filters) : emptyFilters();
  // (the conditions set for every search, this message's own change to them included)
  const st = standingAfter(raw?.standing, j);
  if (j.action === "refine" && (filters.topic || raw?.last?.query)) {
    const base = filters.topic ? filters : { ...filters, topic: s(raw.last.query, 300) };
    // (filters: the same conditions as fields, for a search that can hold them hard instead of ranking on words)
    const merged = underStanding(refined(base, j), st);
    return { ...args, need: needOf(merged), more: false, filters: merged };
  }
  // a new search carries the conditions its own message states (11-23, the conditions test set: "PhD students in Sydney
  // on X" as a first message reached the search as words only, so nothing was checked), and never shows the page an
  // older search held back, even when it is on the same subject as before
  // (its need is then what the message states, topic and conditions; whatever else the model wrote into need, mostly the
  // asker's own card, rides as background that widens the ranking and is never checked: 11-24, "亚特兰大做 coding agent 的"
  // was searched as "人机协作写作合作者、信任校准研究伙伴，…亚特兰大做 coding agent")
  const stated = (t, mine) => mine && s(t?.filter_delta?.add?.topic, 300) ? { need: needOf(mine), ...!args.background && s(args.need, 800) && s(args.need, 800) !== needOf(mine) && s(args.need, 800) !== s(mine.topic, 800) ? { background: s(args.need, 800) } : {} } : {};
  // (a search that states no condition of its own still runs under the standing ones)
  const first = (t) => { const own = firstFilters(t, args.need); return st ? underStanding(own || { ...emptyFilters(), topic: s(t?.filter_delta?.add?.topic || args.need, 300) }, st) : own; };
  // (a new search that states no condition and runs under no rule carries none: the model's own filters and need words
  // are not passed on as conditions. 11-25, testing's SV-A t6: after a students-only search, "now find people working
  // on AI safety" went out as "students only" with student "yes", copied from the conditions on screen)
  const bare = (t) => { const topic = s(t?.filter_delta?.add?.topic, 300); return topic ? { need: topic, filters: undefined, ...s(args.need, 800) && s(args.need, 800) !== topic ? { background: s(args.need, 800) } : {} } : { filters: undefined }; };
  if (j.action === "new_find") { const mine = first(j); return { ...args, more: false, ...mine ? { filters: mine, ...stated(j, mine) } : bare(j) }; }
  // (a search that is one part of a several-part message: the conditions that part states)
  const part = j.subtasks.find((t) => t.action === "new_find");
  if (part && j.action !== "more" && j.action !== "refine") { const mine = first(part); return { ...args, more: false, ...mine ? { filters: mine, ...stated(part, mine) } : bare(part) }; }
  // more of the same search: the same need and the conditions in force
  if (j.action === "more" && j.refers_to === "last_people" && (raw?.last?.query || raw?.people?.query)) return { ...args, need: s(raw.last?.kind === "people" ? raw.last.query : raw.people.query, 400) || args.need, more: true, ...filters.topic ? { filters: underStanding(filters, st) } : {} };
  return args;
}

// ---- layer 1: the state after a turn, from what the code did (never from what a model said it did)
// ev: { now, node, action: "find"|"agent"|"agents"|"reply", query?, more?, shown?: [{handle, name}], to?: {handle, name,
//       preset?: "agenda"|"papers"}, reply?, knocked?: [{handle, name}], judge?, gated? }
export function ctxAfter(prev, ev) {
  const p = prev && typeof prev === "object" && ev.now - (prev.at || 0) < CTX_TTL ? prev : {};
  const next = { node: ev.node || p.node || "", peopleCount: p.peopleCount || 0, filters: normFilters(p.filters), people: p.people || null, agenda: p.agenda || null, paper: p.paper || null, last: p.last || { kind: "none", items: [] }, asked: [], at: ev.now };
  const j = ev.judge || null;
  // the conditions for every search live as long as the session record, not as the screen
  const st = standingAfter(prev && typeof prev === "object" && ev.now - (prev.at || 0) < HIST_TTL ? prev.standing : null, j);
  if (st) next.standing = st;
  // their own words for each rule and when they said it, kept beside the rule (a question about it quotes them)
  const said0 = prev && typeof prev === "object" && ev.now - (prev.at || 0) < HIST_TTL && prev.standing_said && typeof prev.standing_said === "object" ? prev.standing_said : {};
  const said1 = { ...said0 };
  if (j?.standing) { for (const k of Object.keys(j.standing.add || {})) said1[k] = { words: s(ev.said, 200), at: ev.now }; for (const k of Array.isArray(j.standing.drop) ? j.standing.drop : Object.keys(j.standing.drop || {})) delete said1[k]; }
  for (const k of Object.keys(said1)) { const v = st?.[k]; if (!(Array.isArray(v) ? v.length : v)) delete said1[k]; }
  if (Object.keys(said1).length) next.standing_said = said1;
  // a conflict asked about this turn: kept for the answer, one turn
  if (j?.standing_conflict?.length) next.standing_ask = { keys: j.standing_conflict, need: s(j.filter_delta?.add?.topic || ev.said, 300), at: ev.now };
  if (j?.subtasks?.length > 1) next.asked = j.subtasks.map((t) => t.text);
  // the session record: the lists of people that left the screen, whom they opened, whom a request went to
  const pv = prev && typeof prev === "object" && ev.now - (prev.at || 0) < HIST_TTL ? prev : {};
  const h0 = pv.hist && typeof pv.hist === "object" ? pv.hist : {}, tr = +ev.turn > 0 ? { t: +ev.turn } : {}, hist = { lists: [...h0.lists || []], opened: [...h0.opened || []], knocked: [...h0.knocked || []], searches: +h0.searches || 0, ...+h0.batches ? { batches: +h0.batches } : {}, ...h0.qs?.length ? { qs: [...h0.qs] } : {}, openedCount: +h0.openedCount || 0, opens: +h0.opens || (h0.opened || []).length, chose: [...h0.chose || []] };
  const hi = (x) => ({ handle: x.handle || null, label: s(x.name || x.label || x.handle, 90) });
  // an open is kept with the list it came from and its place there ("the second one I opened from the second batch",
  // "the Sydney memory one I opened": the list's search says what they were looked up for)
  const cur0 = p.last?.kind === "people" ? p.last : p.people;
  const opened = (x) => { const k = (cur0?.items || []).findIndex((i) => i?.handle && i.handle === x.handle); hist.opens++; if (!hist.opened.some((y) => y.handle === x.handle)) hist.openedCount++; if (hist.opened[hist.opened.length - 1]?.handle !== x.handle) hist.opened = [...hist.opened, { ...hi(x), ...k >= 0 ? { from: s(cur0.query, 80), n: k + 1 + ((+cur0.first || 1) - 1) } : {}, ...tr }].slice(-60); };
  // a session or paper they chose from a list ("I'll go to the third workshop first"): kept with their own words
  const jk = j && Array.isArray(j.pick) && ["last_agenda", "last_paper"].includes(j.refers_to) ? (j.refers_to === "last_paper" ? "paper" : "agenda") : null;
  if (jk) { const src = p.last?.kind === jk ? p.last : p[jk]; for (const n of j.pick) { const it = src?.items?.[n - 1], label = s(typeof it === "string" ? it : it?.label, 160); if (label) hist.chose = [...hist.chose.filter((c) => c.label !== label), { kind: jk, label, said: s(ev.said, 120), ...tr }].slice(-12); } }
  next.hist = hist;
  // whom or what they picked this turn stays in focus for "her", "that one", "ok, knock"; a new list of that kind ends it
  next.focus = p.focus || null;
  const jl = j && Array.isArray(j.pick) && j.pick.length ? { last_people: "people", last_agenda: "agenda", last_paper: "paper" }[j.refers_to] : null;
  // (a comparison keeps its subject: the one in focus set beside another stays the one in focus. 11-25: after "how
  // does it compare to the first?" the focus moved to the first, and "who's the senior author?" was answered for it)
  if (jl) next.focus = p.focus?.list === jl && p.focus.pick?.length === 1 && j.pick.length > 1 && j.pick[0] === p.focus.pick[0] ? p.focus : { list: jl, pick: j.pick };
  const item = (x) => ({ handle: x.handle || null, label: s(x.name || x.label || x.handle, 160) });
  // what an exit found nothing for this turn is kept one turn, so the next turn does not point at an empty list
  if (ev.unanswered) next.missed = { what: s(ev.unanswered, 200), at: ev.now };
  if (ev.action === "find" && !ev.gated && ev.shown?.length) {
    // "more" puts a new batch on the screen: the list is that batch ("the third one" is its third), numbered from
    // `first` where the screen numbers on (text channels write 5. 6. 7.)
    const isMore = !!(ev.more || j?.action === "more"), seen = isMore ? Math.min(p.peopleCount || 0, ev.shown.length) : 0;
    const batch = seen > 0 && seen < ev.shown.length ? ev.shown.slice(seen) : ev.shown;
    next.peopleCount = ev.shown.length;
    // (rest: how many more fit this search and were not shown yet, for "the sixth" when four are on screen)
    const list = { items: batch.map(item).slice(0, 24), query: s(ev.query, 400), at: ev.now, ...batch !== ev.shown ? { first: seen + 1 } : {}, ...+ev.rest > 0 ? { rest: +ev.rest } : {}, ...tr };
    if (!(ev.more || j?.action === "more") && !jl && next.focus?.list === "people") next.focus = null;
    // the list this one replaces goes to the record (a further page of the same search is one more list there)
    if (p.people?.items?.length) hist.lists = [...hist.lists, { query: s(p.people.query, 120), at: p.people.at || 0, items: p.people.items.slice(0, 12).map(hi), ...p.people.named ? { named: true } : p.people.first > 1 && hist.searches ? { n: hist.searches, page: true } : { n: ++hist.searches }, b: hist.batches = (+hist.batches || 0) + 1, ...p.people.t ? { t: p.people.t } : {} }].slice(-6); if (p.people?.items?.length) hist.qs = [...hist.qs || [], { b: hist.batches, ...p.people.named ? {} : { n: hist.searches, ...p.people.first > 1 ? { page: true } : {} }, q: p.people.named ? "" : s(p.people.query, 120), ...p.people.t ? { t: p.people.t } : {} }].slice(-60);
    next.people = list;
    next.last = { kind: "people", ...list };
    // the conditions in force: a refine merged them, "more" keeps them, anything else is a new search on its own need
    if (j?.action === "refine") { const base = next.filters.topic ? next.filters : { ...next.filters, topic: s(p.last?.query || p.people?.query, 300) }; next.filters = underStanding(refined(base, j), st); }
    else if (!(ev.more || j?.action === "more")) next.filters = underStanding((j?.action === "new_find" ? firstFilters(j, ev.query) : null) || { ...emptyFilters(), topic: s(st && j?.action === "new_find" && j.filter_delta?.add?.topic || ev.query, 300) }, st);
  } else if (ev.action === "agent" && ev.to?.preset) {
    const kind = ev.to.preset === "papers" ? "paper" : "agenda";
    // the agent's own items when it returned them; the answer's lines only when it did not
    const own = typedItems((ev.items || []).filter((i) => i?.kind !== "person"), ev.reply, null, ev.order);
    // the people it named whose cards went out after its answer are a grid like any other ("the first one" is one of them)
    if (ev.cards?.length) { const byId = new Map((ev.items || []).filter((i) => i?.kind === "person").map((i) => [String(i.id), i])); if (p.people?.items?.length) hist.lists = [...hist.lists, { query: s(p.people.query, 120), at: p.people.at || 0, items: p.people.items.slice(0, 12).map(hi), ...p.people.named ? { named: true } : p.people.first > 1 && hist.searches ? { n: hist.searches, page: true } : { n: ++hist.searches }, b: hist.batches = (+hist.batches || 0) + 1, ...p.people.t ? { t: p.people.t } : {} }].slice(-6); if (p.people?.items?.length) hist.qs = [...hist.qs || [], { b: hist.batches, ...p.people.named ? {} : { n: hist.searches, ...p.people.first > 1 ? { page: true } : {} }, q: p.people.named ? "" : s(p.people.query, 120), ...p.people.t ? { t: p.people.t } : {} }].slice(-60); next.people = { items: ev.cards.map((h) => ({ handle: h, label: s(byId.get(String(h))?.title || h, 160) })).slice(0, 24), query: "", named: true, at: ev.now }; next.peopleCount = next.people.items.length; }
    const list = { items: own.length ? own : listItems(ev.reply).map((label) => ({ handle: null, label })), text: s(ev.reply, 1200), at: ev.now };
    if (next.focus?.list === kind && !jl) next.focus = null;
    next[kind] = list;
    next.last = { kind, ...list };
  } else if (ev.action === "agent" && ev.to) {
    next.last = { kind: "person", items: [item(ev.to)], at: ev.now };
    opened(ev.to);
    // an answer about someone of the grid: that person is in focus
    const k = (next.people?.items || []).findIndex((i) => i.handle && i.handle === ev.to.handle);
    if (k >= 0) next.focus = { list: "people", pick: [k + 1] };
  } else if (ev.action === "agents" && ev.shown?.length) {
    next.last = { kind: "person", items: ev.shown.map(item), at: ev.now };
    for (const x of ev.shown) opened(x);
  } else if (ev.knocked?.length) {
    next.last = { kind: "knock", items: ev.knocked.map(item), at: ev.now };
  } else if (ev.action === "reply" && ev.about?.handle) {
    // the network's own answer about one person: that person is what was last shown, as after their bot's answer
    next.last = { kind: "person", items: [item(ev.about)], at: ev.now };
    opened(ev.about);
    const k = (next.people?.items || []).findIndex((i) => i.handle && i.handle === ev.about.handle);
    if (k >= 0) next.focus = { list: "people", pick: [k + 1] };
  } else if (ev.action === "reply") {
    next.last = { kind: "text", items: [], text: s(ev.reply, 400), at: ev.now };
  }
  for (const k of ev.knocked || []) if (!hist.knocked.some((x) => x.handle && x.handle === k.handle)) hist.knocked = [...hist.knocked, { ...hi(k), ...tr }].slice(-40);
  return next;
}

// The items an exit returned (outcome.items: {id, kind, title, attrs}), as they stand on the screen: in the order the
// answer names them (those it does not name come after, still reachable by a description), each with its id, so a later
// "the third one" is that object and not a line of text (11-23: the lists were cut out of the answer's lines)
export function typedItems(items, reply, kinds = null, order = null) {
  const text = String(reply || "").toLowerCase();
  const xs = (Array.isArray(items) ? items : []).filter((i) => i && i.id && i.title && (!kinds || kinds.includes(i.kind)));
  const at = (i) => { const t = String(i.title).toLowerCase(); const k = text.indexOf(t.slice(0, 40)); return k >= 0 ? k : text.indexOf(t.slice(0, 18)); };
  const pos = xs.map((i, k) => ({ i, k, at: at(i) }));
  // the order the agent says it listed them in (outcome.shown) when it gave one; else where each title stands in the answer
  const ord = Array.isArray(order) && order.length ? order.map(String) : null;
  if (ord) for (const x of pos) x.at = ord.indexOf(String(x.i.id));
  const named = pos.filter((x) => x.at >= 0).sort((a, b) => a.at - b.at || a.k - b.k), rest = pos.filter((x) => x.at < 0);
  const attrs = (a) => Object.entries(a && typeof a === "object" ? a : {}).filter(([k, v]) => k !== "why" && v != null && String(Array.isArray(v) ? v.join(", ") : v).trim()).map(([, v]) => String(Array.isArray(v) ? v.slice(0, 6).join(", ") : typeof v === "object" ? "" : v).trim()).filter(Boolean).join(" · ");
  return [...named, ...rest].slice(0, 24).map(({ i }) => ({ handle: i.kind === "person" ? i.id : null, id: String(i.id).slice(0, 80), kind: s(i.kind, 20), label: s([i.title, attrs(i.attrs)].filter(Boolean).join(" — "), 200) }));
}

// the entries of a list answer as they stand on the screen: numbered or bulleted lines, their leading title only
export function listItems(text) {
  const out = [];
  for (const line of String(text || "").split(/\n/)) {
    const m = line.match(/^\s*(?:\d{1,2}[.)、]|[-*•·])\s+(.+)$/);
    if (!m) continue;
    // the whole line: its title with the time, room and people it carries (a follow-up asks for exactly those)
    const t = m[1].replace(/\*\*/g, "").trim();
    if (t.length >= 3) out.push(t.slice(0, 200));
    if (out.length >= 24) break;
  }
  return out;
}

// what the judgment reads this turn: the stored state plus what only this turn knows
export function judgeState(ctx, opts = {}) {
  const { node = "", now = Date.now(), cards = [], talkingTo = "", recent = [] } = opts;
  const c = ctx && typeof ctx === "object" && now - (ctx.at || 0) < CTX_TTL ? ctx : {};
  return { node: node || c.node || "", last: c.last || { kind: "none", items: [] }, filters: c.filters || emptyFilters(), people: c.people || null, agenda: c.agenda || null, paper: c.paper || null, focus: c.focus || null, asked: c.asked || [], cards, talking_to: talkingTo, recent, ...opts.session && ctx?.hist && now - (ctx.at || 0) < HIST_TTL ? { hist: ctx.hist } : {},
    // (the conditions set for every search ride with it: 11-25, testing's SR-1: "from now on skip students" held for
    // its own turn and was gone at the next search. The stored state kept the rule; this copy, which the judgment, the
    // search's arguments and the trace all read, listed its keys and did not carry it)
    ...ctx?.standing && now - (ctx.at || 0) < HIST_TTL ? { standing: ctx.standing, ...ctx.standing_said ? { standing_said: ctx.standing_said } : {} } : {},
    ...ctx?.standing_ask && now - (+ctx.standing_ask.at || 0) < 36e5 ? { standing_ask: ctx.standing_ask } : {} };
}
