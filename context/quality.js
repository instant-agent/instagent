// Reading quality (after the R4 sims read the stored texts in R2): checks that keep a browser's error page, a
// thin page, stale material, a guessed identity or role, and layout noise out of what a person's bot is built from.
// Pure functions only (no fetch, no env), shared by worker.js and reader-cf.js and tested on their own.

/* ---------- 1. a browser's own error page, or next to nothing ---------- */
const BROWSER_ERRORS = [
  [/ERR_TOO_MANY_REDIRECTS|redirected you too many times|重定向次数过多/i, "重定向次数过多"],
  [/ERR_NAME_NOT_RESOLVED|DNS_PROBE_FINISHED|server IP address could not be found|找不到.{0,6}服务器 IP/i, "找不到这个网站"],
  [/ERR_CONNECTION_(REFUSED|RESET|TIMED_OUT|CLOSED)|ERR_TIMED_OUT|took too long to respond|响应时间过长|拒绝了我们的连接请求/i, "连不上这个网站"],
  [/ERR_CERT_[A-Z_]+|Your connection is not private|您的连接不是私密连接/i, "网站证书有问题"],
  [/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_ADDRESS_UNREACHABLE/i, "浏览器没连上网"],
  [/ERR_(EMPTY_RESPONSE|INVALID_RESPONSE|FAILED|ABORTED|BLOCKED_BY_[A-Z_]+|HTTP2_[A-Z_]+|SSL_[A-Z_]+|[A-Z_]{4,})\b/, "浏览器报错"],
  [/This site can.t be reached|无法访问此网站/i, "浏览器打不开这个网站"],
  [/This page isn.t working|该网页无法正常运作|此网页无法正常运作/i, "页面没有正常打开"],
  [/This page has been blocked by|Aw, Snap!|喔唷，崩溃啦/i, "浏览器没能显示这一页"],
];
const visible = (t) => String(t || "").replace(/\s+/g, "");
// CJK says as much in one character as English in two or three: count it twice so the thin line works for both
export const weight = (t) => { const s = visible(t); const cjk = (s.match(/[㐀-鿿豈-﫿]/g) || []).length; return s.length + cjk; };
export function browserError(text) {
  const t = String(text || "");
  // an error page is short; a long page that merely mentions an error code (a blog post about redirects) is content
  if (weight(t) > 1500) return "";
  for (const [re, why] of BROWSER_ERRORS) {
    const m = t.match(re);
    if (m) { const code = (t.match(/\bERR_[A-Z_]{3,}\b/) || [])[0]; return `${why}${code ? `，${code}` : ""}`; }
  }
  return "";
}
// what a logged-in browser handed back (reader/done, the cloud reader): an error page or next to nothing is not read
export const THIN_READ = 60;
export function unreadable(text, zh = true) {
  const why = browserError(text);
  if (why) return zh ? `页面打不开（浏览器报错：${why}），没读到内容。可以把主页内容复制粘贴过来，或者传一张截图` : `The page could not be opened (browser error: ${why}); nothing was read. Paste the page's text or send a screenshot instead.`;
  const w = weight(text);
  if (w && w < THIN_READ) return zh ? `只读到几个字，像是页面没打开或要登录，没算读到。可以把主页内容复制粘贴过来，或者传一张截图` : `Only a few characters came through; the page did not seem to open or needs a login. Paste the page's text or send a screenshot instead.`;
  return "";
}

/* ---------- 2. what someone says beside their links ---------- */
const URL_RE = /https?:\/\/[^\s　-〿一-鿿＀-￯<>"]+/gi;
// a segment that only named a link once the link is gone: "Blog, GitHub, LinkedIn", "Site: and my paper:"
const CONNECT = String.raw`(?:and|&|plus|also|my|our|the|here(?:'s| is)?|see|at|on|links?|这是|还有|以及|和|跟|与|另外|我的|个人|在这|在这里|见|看)`;
const NAMED = String.raw`(?:个人主页|个人网站|个人博客|个人站|个人页|博客|主页|网站|官网|站点|链接|代码|仓库|项目|简历|论文|文章|公众号|推特|领英|知乎|微博|小红书|即刻|b站|github|gitlab|linkedin|twitter|x|google scholar|scholar|huggingface|hugging face|medium|substack|youtube|blog|site|website|homepage|home page|page|cv|resume|paper|papers|repo|repos|code|portfolio|profile)`;
const LABEL = new RegExp(String.raw`^(?:(?:${CONNECT}\s*)*${NAMED}?(?:\s*(?:在这里?|在这儿|在此|here|below|above))?\s*[:：]?\s*)+$`, "i");
// a sentence ends at Chinese punctuation, or at an English . or , followed by a space
const SEG = /((?:[，、;；。!！?？\n]|[.,](?=\s|$))+\s*)/;
export function cleanSaid(raw) {
  const text = String(raw || "").replace(URL_RE, " ");
  const parts = text.split(SEG);
  let out = "";
  for (let i = 0; i < parts.length; i += 2) {
    const seg = parts[i].replace(/[ \t　]+/g, " ").trim(), sep = (parts[i + 1] || "").replace(/\s+/g, " ");
    if (!seg || LABEL.test(seg)) continue;
    out += seg + sep;
  }
  // a trailing comma or colon left by a dropped label goes
  return out.replace(/\s+([，、;；。!！?？])/g, "$1").trim().replace(/[，,、;；:：]+$/, "").trim();
}
// the links in what they said, and their own words without them
export function splitSaid(raw) {
  const links = [...new Set((String(raw || "").match(URL_RE) || []).map((u) => u.replace(/[)\]}>.,;:!?'"，。；：！？」』）]+$/, "")))];
  return { links, words: cleanSaid(raw) };
}
// a chat message (not a whole document pasted or forwarded)
export const chatSaid = (label, text) => /聊天|自我介绍|chat|said/i.test(String(label || "")) || (!label && String(text || "").length <= 1500);

/* ---------- reposts: someone else's words are not theirs ---------- */
// a post line ("- …" under a post list) that is a repost or forward of someone else's post; a quote is kept but marked
const REPOST = /^(?:.{0,60}?\b(?:reposted|retweeted)\b|RT @|Reposted\b|Retweeted\b|Shared (?:a|their) post|.{0,30}?(?:转发了|转推了|已转帖|转帖了|转发自|分享了.{0,10}的)|转发微博\s*$|转发[:：]|Repost\s*$)/i;
const QUOTE = /(?:^|\s)(?:Quote|Quoted|引用)(?:\s|$)/;
export function dropReposts(text, zh = true) {
  let dropped = 0, quoted = 0;
  const lines = String(text || "").split("\n").map((l) => {
    const m = l.match(/^(\s*[-*•]\s+)(.*)$/);
    if (!m) return l;
    let body = m[2];
    // Weibo: what they added comes first, the forwarded chain after "//@"
    const chain = body.indexOf("//@");
    if (chain >= 0) body = body.slice(0, chain).trim();
    if (!body || REPOST.test(body) || /^(转发微博|Repost)$/i.test(body)) { dropped++; return null; }
    if (QUOTE.test(body)) { quoted++; return `${m[1]}${body}${zh ? "（引用了别人的帖子，引用的部分不是 TA 写的）" : " (quotes someone else's post; the quoted part is not theirs)"}`; }
    return `${m[1]}${body}`;
  }).filter((l) => l !== null);
  if (dropped) lines.push("", zh ? `（另有 ${dropped} 条是转发别人的，没算进来）` : `(${dropped} more were reposts of other people's posts, left out.)`);
  return { text: lines.join("\n"), dropped, quoted };
}

/* ---------- 3. material that is years old ---------- */
export const STALE_MS = 365 * 86400e3;
export function newest(dates) {
  let best = 0;
  for (const d of dates || []) { const t = d instanceof Date ? d.getTime() : typeof d === "number" ? d : Date.parse(String(d || "")); if (Number.isFinite(t) && t > best) best = t; }
  return best;
}
// a short dated note for the top of the stored text when the newest dated thing is older than about a year
export function staleNote(dates, { now = Date.now(), zh = true } = {}) {
  const n = newest(dates);
  if (!n || now - n < STALE_MS) return "";
  const y = new Date(n).getUTCFullYear();
  return zh ? `（这些内容最新是 ${y} 年的，可能已经过时）` : `(The newest of this is from ${y}; it may be out of date.)`;
}
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
// the dates of the posts the browser read off an X profile ("· Mar 5, 2023", "· Mar 5" this year, "· 3h" just now)
export function xPostDates(text, now = Date.now()) {
  const out = [], year = new Date(now).getUTCFullYear(), s = String(text || "");
  for (const m of s.matchAll(/·\s*(\d{1,2})\s*([smhd])\b/g)) out.push(now - Number(m[1]) * { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 }[m[2]]);
  for (const m of s.matchAll(/·\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})(?:, (\d{4}))?/g)) out.push(Date.UTC(m[3] ? Number(m[3]) : year, MON[m[1].toLowerCase()], Number(m[2])));
  for (const m of s.matchAll(/·\s*(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/g)) out.push(Date.UTC(m[1] ? Number(m[1]) : year, Number(m[2]) - 1, Number(m[3])));
  return out;
}
// the year a page's address carries (/2023/02-…, /reports/2023-35/), or 0
export function pathYear(path) { const m = String(path || "").match(/(?:^|\/)((?:19|20)\d{2})(?=[\/_-]|$)/); return m ? Number(m[1]) : 0; }
// pages that only list other pages: archives, categories, tags, series, blogrolls, friends' links, pagination, year folders
export const LIST_PATH = /^\/(?:archives?|categories|category|tags?|series|topics?)(?:\/|\.html?|$)|^\/(?:blogroll|friends?|links?|友链|sitemap)(?:\/|\.html?)?$|\/(?:category|categories|tag|tags|page|archives?)\/|^\/(?:19|20)\d{2}(?:\/\d{1,2})?\/?$/i;

/* ---------- 4 and 5. who the page is about, and the role it names ---------- */
const HANDLE_URL = [
  [/^(?:www\.)?github\.com$/i, (s) => s[0]], [/^(?:www\.)?(?:x|twitter)\.com$/i, (s) => s[0]], [/^(?:[a-z]{2,3}\.)?linkedin\.com$/i, (s) => (s[0] === "in" ? s[1] : "")],
  [/^(?:www\.)?instagram\.com$/i, (s) => s[0]], [/^(?:www\.)?zhihu\.com$/i, (s) => (s[0] === "people" ? s[1] : "")], [/^(?:www\.)?medium\.com$/i, (s) => (/^@/.test(s[0] || "") ? s[0].slice(1) : "")],
  [/^(?:www\.)?huggingface\.co$/i, (s) => s[0]], [/^(?:www\.)?gitlab\.com$/i, (s) => s[0]], [/^([\w-]+)\.github\.io$/i, (s, m) => m[1]], [/^([\w-]+)\.substack\.com$/i, (s, m) => m[1]],
];
const NOT_HANDLE = /^(in|people|user|users|u|p|i|home|explore|search|about|login|orgs?|settings|topics|watch|status|intent|share|hashtag|notifications|messages|company|school)$/i;
export function handleOf(raw) {
  let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw); } catch (e) { return ""; }
  const seg = u.pathname.split("/").filter(Boolean);
  for (const [re, pick] of HANDLE_URL) { const m = u.hostname.match(re); if (m) { const h = String(pick(seg, m) || ""); return /^[\w.-]{3,40}$/.test(h) && !NOT_HANDLE.test(h) ? h : ""; } }
  return "";
}
// names they gave themselves in what they said: "我是…" ("I am …"), "网名 …" ("my handle is …"), "I'm Ada Example"
export function saidNames(text) {
  const s = String(text || ""), out = [];
  for (const m of s.matchAll(/(?:我是|我叫|叫我|网名|昵称|英文名|笔名|本名|真名)\s*[：:“"「]?\s*([㐀-鿿]{2,4}|[A-Za-z][\w.-]{2,30}(?: [A-Z][a-z]{1,20})?)/g)) out.push(m[1]);
  for (const m of s.matchAll(/(?:\bI'?m\b|\bI am\b|\b[Mm]y name is\b|\b[Cc]all me\b|\baka\b|\bThis is\b)\s+([A-Z][a-z][\w'-]{0,20}(?: [A-Z][a-z][\w'-]{0,20})?)/g)) out.push(m[1]);
  return out.filter((x) => !/^(an?|the|from|at|in|on|working|building|doing|currently|now|here)$/i.test(x.split(" ")[0]));
}
// what may show that a page is this person's: their name, the names they said, their handles on their other links
export function identityMarks({ name = "", said = [], urls = [], except = "" } = {}) {
  const out = new Set();
  const add = (x) => { const v = String(x || "").trim(); if (v && (/[㐀-鿿]/.test(v) ? v.length >= 2 : v.replace(/\s/g, "").length >= 3)) out.add(v); };
  add(name);
  for (const t of said) for (const n of saidNames(t)) add(n);
  let ex = ""; try { ex = except ? new URL(/^https?:/i.test(except) ? except : "https://" + except).hostname.replace(/^www\./, "") : ""; } catch (e) { ex = ""; }
  for (const u of urls) { let h = ""; try { h = new URL(/^https?:/i.test(u) ? u : "https://" + u).hostname.replace(/^www\./, ""); } catch (e) { continue; } if (ex && h === ex && !/\.github\.io$/i.test(h)) continue; add(handleOf(u)); }
  return [...out].slice(0, 12);
}
const squash = (t) => String(t || "").toLowerCase().replace(/[\s_.\-·•]+/g, "");
export function hasMark(text, marks) {
  const t = String(text || "").toLowerCase(), sq = squash(text);
  return (marks || []).some((m) => { const v = String(m).toLowerCase(); return t.includes(v) || (squash(v).length >= 4 && sq.includes(squash(v))); });
}
export const ROLE_WORD = /创始人|联合创始人|创办|创立|发起人|主理人|负责人|作者|维护者|贡献者|核心开发|开发者|工程师|研究员|科学家|教授|讲师|博士|硕士|学生|研究生|实习|讲者|演讲|嘉宾|主持|顾问|合伙人|投资人|总监|经理|总裁|副总裁|董事|主编|编辑|设计师|架构师|产品经理|首席|成员|团队|CEO|CTO|COO|CFO|CPO|VP\b|founder|co-?founder|author|maintainer|contributor|committer|creator|developer|engineer|researcher|scientist|professor|lecturer|ph\.?d|student|intern|speaker|keynote|host|advisor|adviser|partner|investor|director|manager|president|head of|lead\b|chief|editor|designer|architect|member|owner|staff|fellow/i;
export const UNKNOWN_ROLE = "看不出";
const norm = (t) => String(t || "").replace(/[\s　]+/g, " ").replace(/[“”"「」]/g, "'").trim();
// the page's own words: the model is asked for a quote, a quote not on the page (or from its header) does not count
export function quoted(evidence, text) {
  const e = norm(evidence).replace(/^\.\.\.|\.\.\.$|^…|…$/g, "").trim();
  if (e.length < 4) return false;
  return norm(text).includes(e);
}
// checks one reading of the model (understand) against the pages it was given
// (site: the pages of one personal site, where one page naming them is enough for the rest; postsBy: the site's feed
// names them as the author of its posts)
export function checkReading(u, pages, { marks = [], name = "", zh = true, site = false, postsBy = false, stated = false, linked = false } = {}) {
  if (!u || u.failed || !Array.isArray(u.pages)) return u;
  const unknown = zh ? UNKNOWN_ROLE : "unclear";
  const anyMark = marks.length ? pages.some((p) => hasMark(p.text, marks)) : true;
  for (const l of u.pages) {
    const p = pages[Number(l.n) - 1];
    if (!p) continue;
    const role = String(l.role || "").trim();
    const onPage = quoted(l.evidence, p.text);
    if (!onPage) l.evidence = "";
    // a role is named on the page, in the quote, with the role word or the person in it; otherwise it was guessed
    // what they said themselves about the page (stated) stands in for their name on it: the role is theirs, marked so
    const theirWord = stated && /^(据 ?TA ?说|据其本人说|by their account|they say)/i.test(role);
    if (role && !theirWord && !/^(看不出|unclear|unknown|n\/a|无|none)$/i.test(role) && !(onPage && (ROLE_WORD.test(l.evidence) || hasMark(l.evidence, marks)))) { l.role = unknown; l.guessed = role; }
    // a page that never names them (nor a handle of theirs) is not said to be theirs, unless they said how it is
    if (!stated && !linked && marks.length && (l.relation === "self" || l.relation === "about") && !(site ? anyMark : hasMark(p.text, marks))) { l.relation = "unclear"; l.unverified = true; }
  }
  if (u.posts && marks.length && !anyMark && !postsBy && (u.posts.relation === "self" || u.posts.relation === "about")) u.posts = { ...u.posts, relation: "unclear", unverified: true };
  // who: a name the pages never show is not put on them
  if (name && u.who && String(u.who).includes(name) && !pages.some((p) => String(p.text).includes(name))) {
    u.who = anyMark ? String(u.who).split(name).join(zh ? "TA" : "they") : u.pages.map((l) => l.what).filter(Boolean).join(zh ? "；" : "; ");
  }
  return u;
}

/* ---------- 7 and 8. the body of a page: JSON-LD without contact details, and the main text without layout ---------- */
const PERSONISH = /^(Person|ProfilePage|Organization|Corporation|EducationalOrganization|WebSite|AboutPage)$/;
export function jsonLd(html) {
  const out = { lines: [], sameAs: [], secrets: [] };
  for (const m of String(html || "").matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch (e) { continue; }
    const list = (Array.isArray(j) ? j : j && Array.isArray(j["@graph"]) ? j["@graph"] : [j]).map((x) => (x && x.mainEntity ? x.mainEntity : x));
    for (const x of list) {
      if (!x || typeof x !== "object") continue;
      const type = [].concat(x["@type"] || []).join(",");
      for (const k of ["email", "telephone", "faxNumber"]) for (const v of [].concat(x[k] || [])) out.secrets.push(String(v).replace(/^mailto:|^tel:/i, ""));
      if (!PERSONISH.test(type.split(",")[0] || "")) continue;
      const nm = (v) => (v && typeof v === "object" ? v.name : v);
      const line = (k, v) => { const t = [].concat(v || []).map(nm).filter((s) => typeof s === "string" && s.trim()).join(", "); if (t) out.lines.push(`${k}: ${t}`); };
      line("Name", x.name); line("Also known as", x.alternateName); line("Job title", x.jobTitle); line("Works for", x.worksFor); line("Description", x.description);
      line("Location", x.address && typeof x.address === "object" ? [x.address.addressLocality, x.address.addressCountry].filter(Boolean).join(", ") : "");
      line("Knows about", x.knowsAbout); line("Alumni of", x.alumniOf); line("Award", x.award);
      for (const s of [].concat(x.sameAs || [])) if (/^https?:\/\//i.test(String(s))) out.sameAs.push(String(s));
    }
  }
  out.sameAs = [...new Set(out.sameAs)];
  return out;
}
// contact details never go into a person's material from a page's metadata
export function scrubContacts(text, secrets = []) {
  let t = String(text || "");
  for (const s of secrets) if (s && s.length >= 5) { t = t.split(s).join(""); const digits = s.replace(/[^\d+]/g, ""); if (digits.length >= 7) t = t.split(digits).join(""); }
  return t;
}
// the profiles a page's JSON-LD links to that are worth reading as the person's own (one level, kept only when theirs)
export const SAME_AS = /(^|\.)(github\.com|linkedin\.com|x\.com|twitter\.com|scholar\.google\.[a-z.]+|huggingface\.co|orcid\.org|zhihu\.com|medium\.com|substack\.com|youtube\.com|bilibili\.com|weibo\.com)$/i;
export function sameAsLinks(list, max = 4) {
  const out = [];
  for (const s of list || []) { let u; try { u = new URL(s); } catch (e) { continue; } if (SAME_AS.test(u.hostname.replace(/^www\./, "")) && u.pathname.split("/").filter(Boolean).length) out.push(u.href); if (out.length >= max) break; }
  return out;
}
// the element that starts at `start` with its children (balanced on its own tag name)
function blockAt(html, start) {
  const tag = (html.slice(start + 1).match(/^[a-zA-Z][a-zA-Z0-9]*/) || [""])[0].toLowerCase();
  if (!tag) return "";
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, "gi");
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) { if (m[2]) continue; depth += m[1] ? -1 : 1; if (depth === 0) return html.slice(start, re.lastIndex); }
  return html.slice(start);
}
function dropBlocks(html, opener) {
  let out = html, guard = 0, m;
  const re = new RegExp(opener.source, opener.flags.replace("g", ""));
  while (guard++ < 200 && (m = out.match(re))) { const b = blockAt(out, m.index); out = out.slice(0, m.index) + " " + out.slice(m.index + Math.max(b.length, m[0].length)); }
  return out;
}
const NOISE = [/<(script|style|noscript|template|svg|nav|aside|footer|iframe|button|select)\b[^>]*>/i,
  /<(div|section|ul|ol|td|table|span|p|header|footer)\b[^>]*\b(?:class|id)=["'][^"']*\b(?:sidebar|widget|widgets|menu|navbar|navigation|breadcrumbs?|share|sharing|social|related|comments?|comment-respond|respond|pagination|pager|footer|site-header|cookie|banner|subscribe|newsletter|advert|ads?)\b[^"']*["'][^>]*>/i];
const tagText = (h) => String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
const linkText = (h) => [...String(h).matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => tagText(m[1])).join(" ");
const TIERS = [
  /<(div|section|td|article)\b[^>]*\b(?:class|id|itemprop)=["'][^"']*\b(?:entry-content|post-content|post_content|postcontent|article-content|article-body|article__body|post-body|post__content|story-body|markdown-body|rich_media_content|entry|articleBody|post-entry|single-content)\b[^"']*["'][^>]*>/gi,
  /<(article)\b[^>]*>/gi,
  /<(main)\b[^>]*>|<(div|section|td)\b[^>]*\brole=["']main["'][^>]*>|<(div|section|td)\b[^>]*\b(?:class|id)=["'](?:[^"']*\s)?(?:content|main-content|main_content|main|post|single|page-content|primary)(?:\s[^"']*)?["'][^>]*>/gi,
];
// the main text of an article-like page: the post body when the page marks one, without menus, sidebars, comments and
// footers; a page that marks none (or a listing with many articles) is left as it is
export function mainHtml(html) {
  const h = String(html || "");
  const body = (h.match(/<body\b[^>]*>([\s\S]*)<\/body>/i) || [])[1] || h;
  for (const [i, tier] of TIERS.entries()) {
    const found = [...body.matchAll(tier)];
    if (i === 1 && found.length > 2) continue;
    let best = null, bestLen = 0;
    for (const m of found) {
      const block = dropBlocks(blockAt(body, m.index), NOISE[0]);
      const clean = dropBlocks(block, NOISE[1]), t = tagText(clean), links = linkText(clean);
      const len = t.length - links.length;
      if (len > bestLen && t.length >= 200 && links.length < t.length * 0.5) { best = clean; bestLen = len; }
    }
    if (best) {
      return { html: best, found: true };
    }
  }
  return { html: dropBlocks(dropBlocks(body, NOISE[0]), NOISE[1]), found: false };
}

/* ---------- 9. their own recent works, as links with dates ---------- */
// Every reader hands its works as {date, title, url, text, repost, pinned}; this turns them into one shared section the
// bot can quote: the links of about the last 6 months (newest first), and the full text of the last 60 days. A date
// that is not on the page is never made up: works without one keep their page order and say so once.
export const WORKS_MONTHS = 6, WORKS_MS = 183 * 86400e3, FULL_DAYS = 60, FULL_MS = FULL_DAYS * 86400e3;
export const WORKS_MAX = 40, FULL_EACH = 3000, FULL_TOTAL = 20000, OLDER_MAX = 5;
export const WORKS_HEAD = "## 最近的作品（近 6 个月）", OLDER_HEAD = "## 较早的作品（近 6 个月没有新作品）", FULL_HEAD = "## 近两个月的全文", NO_DATES = "（没拿到日期）";
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
const UNIT = { 秒: 1e3, 分钟: 60e3, 分: 60e3, 小时: 3600e3, 天: 86400e3, 周: 7 * 86400e3, 个月: 30 * 86400e3, 月: 30 * 86400e3, 年: 365 * 86400e3,
  second: 1e3, minute: 60e3, hour: 3600e3, day: 86400e3, week: 7 * 86400e3, month: 30 * 86400e3, year: 365 * 86400e3 };
// a work's date as ms (0 when there is none): ISO, RFC 822, Weibo's "Sat Oct 05 12:00:00 +0800 2026", unix seconds or
// ms, "2026-10-05", "2026年10月5日", "10-05" / "10月5日" (this year), "3天前", "昨天", "5 hours ago"
export function workDate(raw, now = Date.now()) {
  if (raw === null || raw === undefined || raw === "" || raw === 0) return 0;
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : 0;
  if (typeof raw === "number" || /^\d{9,13}$/.test(String(raw).trim())) { const n = Number(raw); return n > 0 ? (n < 1e11 ? n * 1000 : n) : 0; }
  const s = String(raw).trim();
  let m;
  if (/^刚刚|^just now$/i.test(s)) return now;
  if (/^今天/.test(s)) return now;
  if (/^昨天/.test(s)) return now - 86400e3;
  if (/^前天/.test(s)) return now - 2 * 86400e3;
  if ((m = s.match(/^(\d+)\s*(秒|分钟|分|小时|天|周|个月|月|年)前/))) return now - Number(m[1]) * UNIT[m[2]];
  if ((m = s.match(/^(\d+)\s*(second|minute|hour|day|week|month|year)s?\s+ago$/i))) return now - Number(m[1]) * UNIT[m[2].toLowerCase()];
  if ((m = s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/)) || (m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[^\d:T])/))) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2})月(\d{1,2})日/)) || (m = s.match(/^(\d{1,2})-(\d{1,2})$/))) {
    const y = new Date(now).getUTCFullYear(), t = Date.UTC(y, +m[1] - 1, +m[2]);
    return t > now + 86400e3 ? Date.UTC(y - 1, +m[1] - 1, +m[2]) : t;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}
// the day a work was posted, in the zone its date carries ("+0800"), else in `tz` minutes east of UTC
export function workDay(raw, now = Date.now(), tz = 0) {
  const t = workDate(raw, now);
  if (!t) return "";
  const s = typeof raw === "string" ? raw.trim() : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) return s.slice(0, 10);
  const off = s.match(/([+-])(\d{2}):?(\d{2})(?:\s+\d{4})?$/);
  const min = off ? (off[1] === "-" ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) : tz;
  return new Date(t + min * 60e3).toISOString().slice(0, 10);
}
// a date the platform writes into its own ids: TikTok / 抖音 video ids carry their unix time in the top bits, and
// 小红书 note ids (24 hex) in their first 8; a value outside the platform's years is not used
export function snowflakeDate(id, now = Date.now()) {
  if (!/^\d{15,20}$/.test(String(id || ""))) return 0;
  const t = Number(BigInt(String(id)) >> 32n) * 1000;
  return t >= Date.UTC(2016, 0, 1) && t <= now + 2 * 86400e3 ? t : 0;
}
export function objectIdDate(id, now = Date.now()) {
  if (!/^[0-9a-f]{24}$/i.test(String(id || ""))) return 0;
  const t = parseInt(String(id).slice(0, 8), 16) * 1000;
  return t >= Date.UTC(2013, 0, 1) && t <= now + 2 * 86400e3 ? t : 0;
}
// Instagram shortcodes are the media id in base64 (A-Z a-z 0-9 - _), and the id's top bits are milliseconds since
// Instagram's epoch (2011-08-24 21:07:01.721 UTC); a longer code (private shares) starts with the same 11 characters
const IG_ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function shortcodeDate(code, now = Date.now()) {
  const s = String(code || "");
  if (!/^[\w-]{11,}$/.test(s)) return 0;
  let n = 0n;
  for (const c of s.slice(0, 11)) n = n * 64n + BigInt(IG_ABC.indexOf(c));
  const t = Number(n >> 23n) + 1314220021721;
  return t >= Date.UTC(2012, 0, 1) && t <= now + 2 * 86400e3 ? t : 0;
}
// Instagram's own alt text names the day: "Photo by Ann on October 05, 2026", "… 2026年10月5日"
export function altDate(alt) {
  const s = String(alt || "");
  let m = s.match(new RegExp(`\\bon (${MONTHS}) (\\d{1,2}), (\\d{4})`, "i"));
  if (m) return Date.UTC(+m[3], MONTHS.split("|").indexOf(m[1].toLowerCase()), +m[2]);
  m = s.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : 0;
}
// the date a site's ids give, for a work the page showed without one
export function idDate(site, url, now = Date.now()) {
  const u = String(url || "");
  if (site === "tiktok" || site === "douyin") { const m = u.match(/\/(?:video|photo|note)\/(\d{15,20})/); return m ? snowflakeDate(m[1], now) : 0; }
  if (site === "xiaohongshu") { const m = u.match(/\/(?:explore|discovery\/item|user\/profile\/\w+)\/([0-9a-f]{24})/i); return m ? objectIdDate(m[1], now) : 0; }
  if (site === "instagram") { const m = u.match(/\/(?:p|reel|tv)\/([\w-]{11,})/); return m ? shortcodeDate(m[1], now) : 0; }
  return 0;
}
const oneLine = (t) => String(t || "").replace(/\s+/g, " ").trim();
const clip = (t, n) => { const s = String(t || "").trim(); return s.length > n ? s.slice(0, n).trimEnd() + "…" : s; };
export const workTitle = (w) => clip(oneLine(w.title) || oneLine(String(w.text || "").split(/\n/).find((l) => l.trim()) || "") || "（没有文字说明）", 80).replace(/ · /g, "·");
const isRepost = (w) => !!w.repost || REPOST.test(oneLine(w.title)) || REPOST.test(oneLine(w.text).slice(0, 120)) || /^(转发微博|Repost)$/i.test(oneLine(w.text));
// the section: {text, listed, full, older}; `tz` is the zone for dates given as plain instants (Chinese sites: 480)
export function recentWorks(list, { now = Date.now(), tz = 0, max = WORKS_MAX, each = FULL_EACH, total = FULL_TOTAL, older = OLDER_MAX } = {}) {
  const seen = new Set(), items = [];
  let reposts = 0;
  for (const [i, w] of (list || []).entries()) {
    if (!w || (!w.url && !w.title && !w.text)) continue;
    if (isRepost(w)) { reposts++; continue; }
    const key = w.url ? String(w.url).replace(/#.*$/, "") : "t:" + oneLine(w.title || w.text).slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    const t = workDate(w.date, now);
    items.push({ ...w, i, t, day: t ? workDay(w.date, now, tz) : "" });
  }
  const dated = items.filter((x) => x.t).sort((a, b) => b.t - a.t || a.i - b.i), undated = items.filter((x) => !x.t);
  const recent = dated.filter((x) => now - x.t <= WORKS_MS), old = dated.filter((x) => now - x.t > WORKS_MS);
  const line = (x) => `- ${[x.day, workTitle(x), x.url].filter(Boolean).join(" · ")}`;
  const out = [];
  let listed = [];
  if (recent.length || (undated.length && !old.length)) {
    listed = [...recent, ...undated].slice(0, max);
    out.push(WORKS_HEAD);
    if (!dated.length) out.push(NO_DATES);
    out.push(...listed.map(line));
    const noDay = listed.filter((x) => !x.t).length;
    if (dated.length && noDay) out.push(`（最后 ${noDay} 条没拿到日期）`);
    if (old.length) out.push(`（6 个月以前的 ${old.length} 条没列）`);
  } else if (old.length) {
    listed = [...old.slice(0, older), ...undated.slice(0, Math.max(0, max - older))];
    out.push(OLDER_HEAD, ...listed.map(line));
    if (old.length > older) out.push(`（更早的 ${old.length - older} 条没列）`);
  }
  if (reposts && out.length) out.push(`（另有 ${reposts} 条是转发别人的，没算进来）`);
  // the full text of the last 60 days, each and all capped; a text that says no more than its title is not repeated
  const full = [];
  let used = 0;
  for (const x of recent) {
    if (now - x.t > FULL_MS) break;
    const body = String(x.text || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!body || oneLine(body) === oneLine(x.title) || (!oneLine(x.title) && oneLine(body).length <= 80)) continue;
    const room = Math.min(each, total - used);
    if (room < 200) break;
    const cutBody = clip(body, room);
    full.push(`### ${workTitle(x)} (${x.day})${x.url ? " " + x.url : ""}\n\n${cutBody}`);
    used += cutBody.length;
  }
  const text = [out.join("\n"), full.length ? `${FULL_HEAD}\n\n${full.join("\n\n")}` : ""].filter(Boolean).join("\n\n");
  return { text, listed: listed.length, full: full.length, older: !recent.length && old.length > 0 };
}
// a reader's result with its works folded into the text (the works themselves are not stored)
export const CN_SITES = /^(weibo|douyin|xiaohongshu|bilibili|jike|zhihu|douban|juejin|sspai|xueqiu|xiaoyuzhou)$/;
export function withWorks(r, { site = "", now = Date.now() } = {}) {
  if (!r || !Array.isArray(r.works)) return r;
  const { works, ...rest } = r;
  const filled = works.map((w) => (w && !workDate(w.date, now) ? { ...w, date: idDate(site, w.url, now) || (site === "instagram" ? altDate(w.text) || altDate(w.title) : 0) || w.date } : w));
  const sec = recentWorks(filled, { now, tz: CN_SITES.test(site) ? 480 : 0 });
  return sec.text ? { ...rest, text: [String(rest.text || "").trim(), sec.text].filter(Boolean).join("\n\n") } : rest;
}
// the dates of the works listed in a stored text (for the stale-material note)
export const worksDates = (text) => [...String(text || "").matchAll(/^- (\d{4}-\d{2}-\d{2}) · /gm)].map((m) => Date.parse(m[1]));
// a stored text without its works sections (they come last), when a newer read brings its own
export function dropWorks(text) {
  const t = String(text || ""), at = [WORKS_HEAD, OLDER_HEAD, FULL_HEAD].map((h) => t.indexOf(h)).filter((i) => i >= 0);
  return at.length ? t.slice(0, Math.min(...at)).trimEnd() : t;
}
