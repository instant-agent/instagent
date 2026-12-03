// The few pages a person sees here: choose what to connect (one tap for Google / Outlook / Luma, a pasted link only for
// iCloud and other calendars), connected, expired. Phone-first, light/dark, no scripts.

const CSS = `:root{--bg:#fff;--fg:#111;--mut:#666;--line:#e5e5e5;--acc:#E5342A;--card:#f6f6f6}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#eee;--mut:#9a9a9a;--line:#2a2a2a;--card:#1d1d1d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",sans-serif}
main{max-width:520px;margin:0 auto;padding:28px 16px 48px}h1{font-size:22px;margin:0 0 8px}p{margin:8px 0}.lead{color:var(--mut);font-size:15px;margin-bottom:18px}
.opt{display:flex;align-items:center;gap:12px;width:100%;padding:14px;margin:10px 0;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg);text-decoration:none}
.opt b{display:block;font-size:16px}.opt small{display:block;color:var(--mut);font-size:13px;line-height:1.4}.opt .go{margin-left:auto;color:var(--mut);font-size:20px}
.ic{width:34px;height:34px;flex:none;border-radius:8px;display:grid;place-items:center;font-weight:700;font-size:15px;color:#fff}
form{margin:12px 0 4px}input[type=url]{width:100%;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--fg);font-size:15px}
button{margin-top:10px;width:100%;padding:12px;border:0;border-radius:10px;background:var(--acc);color:#fff;font-size:16px;font-weight:600}
details.opt{display:block;padding:0}details.opt>summary{display:flex;align-items:center;gap:12px;padding:14px;cursor:pointer;list-style:none}details.opt>summary::-webkit-details-marker{display:none}
details.opt[open]>summary .go{transform:rotate(90deg)}.inner{padding:0 14px 14px}ol{padding-left:20px;margin:6px 0}li{margin:3px 0;font-size:14px}
.err{background:#fde8e7;color:#a11;padding:10px;border-radius:8px}@media (prefers-color-scheme:dark){.err{background:#3a1715;color:#f6b4ae}}
.small{color:var(--mut);font-size:13px}h2{font-size:13px;color:var(--mut);font-weight:600;margin:22px 0 4px;text-transform:uppercase;letter-spacing:.04em}`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function page(title, body, status = 200) {
  return new Response(`<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · instagent</title><style>${CSS}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

const ICON = { google: ["G", "#4285F4"], outlook: ["O", "#0A64AD"], luma: ["L", "#111"], icloud: ["i", "#8E8E93"], ics: ["·", "#8E8E93"], gmail: ["M", "#C5221F"] };
const icon = (k) => `<span class=ic style="background:${ICON[k][1]}">${ICON[k][0]}</span>`;

const T = {
  zh: {
    title: "连接你的日历", lead: "只读，不会改你的日历。别人只能看到你哪段时间有空，看不到日程内容。",
    google: ["Google 日历", "用 Google 账号登录授权"], outlook: ["Outlook / Microsoft 365", "用微软账号登录授权"],
    luma: ["Luma", "读你报名和主办的活动，包括待审批的"], gmail: ["Gmail", "读 Luma 的报名邮件，审批通过了会知道"],
    icloud: ["iPhone / iCloud 日历", "苹果没有授权入口，贴一个公开日历链接"], ics: ["其他日历", "任何能导出 iCal / ICS 链接的日历"],
    more: "也可以", paste: "粘贴链接", connect: "连接",
    icloudSteps: ["打开 iPhone 的「日历」→ 底部「日历」", "点要分享的那个日历旁的 ⓘ", "打开「公开日历」，点「共享链接」→ 拷贝", "粘贴到这里"],
    icloudNote: "公开日历的链接谁拿到都能看到日程标题，建议只公开工作用的那个日历。",
    icsNote: "Google 设置里「iCal 格式的私密地址」、Outlook「发布日历」的 ICS 链接、Luma 设置里的 iCal 订阅链接都可以。",
    bad: "这个链接打开不是日历。换成以 webcal:// 或 https:// 开头、以 .ics 结尾的那个链接试试。",
    fetch: "这个链接现在打不开。确认复制完整了，或者过一会儿再试。",
    unavailable: "暂不可用",
  },
  en: {
    title: "Connect your calendar", lead: "Read only; we never change your calendar. Others only see when you're free, never what's on it.",
    google: ["Google Calendar", "Sign in with Google"], outlook: ["Outlook / Microsoft 365", "Sign in with Microsoft"],
    luma: ["Luma", "The events you registered for or host, pending ones too"], gmail: ["Gmail", "Luma's registration emails, so you know when you're approved"],
    icloud: ["iPhone / iCloud", "Apple has no sign-in for this: paste a public calendar link"], ics: ["Another calendar", "Any calendar that gives an iCal / ICS link"],
    more: "Also", paste: "Paste a link", connect: "Connect",
    icloudSteps: ["Calendar app → Calendars", "Tap ⓘ next to the calendar", "Turn on Public Calendar → Share Link → Copy", "Paste it here"],
    icloudNote: "Anyone with a public calendar link can see event titles. Share only your work calendar.",
    icsNote: "Google's secret address in iCal format, Outlook's published ICS link, or Luma's iCal subscription all work.",
    bad: "That link isn't a calendar. Use the webcal:// or https:// link ending in .ics.",
    fetch: "That link couldn't be opened. Check that it's complete, or try again shortly.",
    unavailable: "not available yet",
  },
};

// the choice: sign-ins first, a pasted link for what has no sign-in. oauth = providers whose sign-in works here
export function connectPage(lang, code, { err, oauth = [], open = "", personal = false } = {}) {
  const t = lang === "en" ? T.en : T.zh;
  const btn = (k) => oauth.includes(k)
    ? `<a class=opt href="/c/${code}/${k}">${icon(k)}<span><b>${esc(t[k][0])}</b><small>${esc(t[k][1])}</small></span><span class=go>›</span></a>`
    : `<div class=opt style="opacity:.5">${icon(k)}<span><b>${esc(t[k][0])}</b><small>${esc(t.unavailable)}</small></span></div>`;
  const form = (k) => `<form method=post action="/c/${code}"><input type=hidden name=k value=${k}><input type=url name=url required placeholder="webcal://… / https://….ics" autocomplete=off autocapitalize=off><button>${esc(t.connect)}</button></form>`;
  const e = err ? `<p class=err>${esc(err === "bad" ? t.bad : t.fetch)}</p>` : "";
  const fold = (k, steps, note) => `<details class=opt${open === k ? " open" : ""}><summary>${icon(k)}<span><b>${esc(t[k][0])}</b><small>${esc(t[k][1])}</small></span><span class=go>›</span></summary><div class=inner>${steps ? `<ol>${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}${note ? `<p class=small>${esc(note)}</p>` : ""}${open === k ? e : ""}${form(k)}</div></details>`;
  const response = page(t.title,
    `<p class=lead>${esc(t.lead)}</p>
${btn("google")}${btn("outlook")}${btn("luma")}
${fold("icloud", t.icloudSteps, t.icloudNote)}
<h2>${esc(t.more)}</h2>
${btn("gmail")}
${fold("ics", null, t.icsNote)}`, err ? 400 : 200);
  // Browsers send Origin: null on a native POST under no-referrer. Keep the
  // signed path out of referrers while allowing the local site's same-origin check.
  if (personal) response.headers.set("referrer-policy", "strict-origin");
  return response;
}

const NAMES = { calendar: ["日历", "Calendar"], luma: ["Luma", "Luma"], google: ["Google 日历", "Google Calendar"], gmail: ["Gmail", "Gmail"], outlook: ["Outlook", "Outlook"], calendly: ["Calendly", "Calendly"], calcom: ["Cal.com", "Cal.com"], eventbrite: ["Eventbrite", "Eventbrite"], notion: ["Notion", "Notion"] };

// where the page that sent someone here wants them back after a sign-in: the site's own addresses only (SITE_DOMAIN,
// default neu.rip), so this service never sends anyone to a place it was merely told; a local run also takes its own machine
export const siteDomain = (env) => String(env?.SITE_DOMAIN || "").trim().replace(/^\.+|\.+$/g, "").toLowerCase() || "neu.rip";
export function safeBack(raw, local = false, personalOrigin = null, site = "neu.rip") {
  try {
    const u = new URL(String(raw || ""));
    if (personalOrigin !== null) return personalOrigin && u.origin === new URL(personalOrigin).origin ? u.toString() : "";
    if (u.protocol === "https:" && (u.hostname === site || u.hostname.endsWith("." + site))) return u.toString();
    if (local && u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost")) return u.toString();
  } catch { /* not an address */ }
  return "";
}
// a way back under a page that ends the sign-in: a button, and for the done page also the trip itself. A sign-in window
// the page opened closes (the page under it reads the status); a tab that came here goes back to the page after a moment
export function backHtml(lang, back, go = false) {
  if (!back) return "";
  const zh = lang !== "en";
  return `<p><a class=opt style="justify-content:center;font-weight:600" href="${esc(back)}">${zh ? "返回" : "Go back"}</a></p>`
    + (go ? `<script>try{window.close()}catch(e){}setTimeout(function(){location.replace(${JSON.stringify(back).replace(/</g, "\\u003c")})},1200)</script>` : "");
}

export function donePage(lang, what, n, back = "") {
  const zh = lang !== "en";
  const name = (NAMES[what] || [what, what])[zh ? 0 : 1];
  const count = n != null ? (zh ? `读到接下来四周的 ${n} 个日程。` : `Found ${n} events in the next four weeks.`) : "";
  if (back) return page(zh ? `${name}连上了` : `${name} connected`, `<p>${count}${zh ? "正在返回…" : "Taking you back…"}</p>${backHtml(lang, back, true)}`);
  return page(zh ? `${name}连上了` : `${name} connected`,
    `<p>${count}${zh ? "回到聊天里，问「我这周有什么安排」或者「帮我和 TA 约个时间」都可以。" : "Go back to the chat and ask what's on this week, or to find a time with someone."}</p><p class=small>${zh ? "随时可以在聊天里说「断开日历」。" : "Say 'disconnect my calendar' in the chat any time."}</p>`);
}
