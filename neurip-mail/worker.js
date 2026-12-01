// neurip-mail (11-23): the invite mail service at mail.neu.rip
//   - stores each invitee's mail content, renders invite.html, signs their /t/ link, sends via Resend
//   - guards the sending domain: suppression list, auto-pause on bounce/complaint rates (no daily cap: the user, 11-28)
//   - one-click unsubscribe (RFC 8058) at /u/<token>; Resend webhooks (bounce, complaint, delivered, opened…) at /webhook/resend
//   - batches (11-30, the user: "之后有更多要发的，可以进mailing表去核对，并可以监测打开和进入等行为"): table mailing, one row
//     per person per batch, keyed by the invite identity (p<author_id> / a<jobseeker_id> / h<handle>); each send records
//     delivered → mail opened (Resend open tracking) → link opened → first chat → confirmed (the neu.rip site's invite_opens,
//     pulled every 10 minutes on token_hash); the Alibaba-mailbox group gets its mail and link here and is sent by hand
//   - /ops: the batch table for the user (cookie sign-in with the ops key)
// No click tracking: Resend would rewrite the /t/ link through its own domain; link opens come from neu.rip itself.
// Admin: Authorization: Bearer <OPS_KEY>. Secrets: RESEND_KEY (neu.rip send-only), INVITE_KEY (same as neurips-site), OPS_KEY,
// WEBHOOK_SECRET, NEURIP_OPS_KEY (the neu.rip site's OPS_KEY, for /admin/invite-opens), RESEND_READ_KEY (full access, for the archive).
// Archive (11-30, the user: Resend keeps data only for a limited time): D1 resend-archive (binding ARC, archive.js / archive.sql) keeps
// every Resend email, every status event and what people did after the mail; webhook at once + GET /emails every 10 minutes.
import TPL from "./invite.html";
import { archiveWebhook, archiveApi, archiveBehavior, archiveMigrate, archiveStats, addBehavior } from "./archive.js";

const FROM = "Peng <yipeng@neu.rip>";
// who a mail is from (11-30, the user: some groups may go from neurips.bio): mailing.sender picks one; null = neu.rip.
// Replies always come back to yipeng@neu.rip (neurips.bio does not receive mail).
const SENDERS = { "neu.rip": { from: FROM, key: "RESEND_KEY" }, "neurips.bio": { from: "Peng <yipeng@neurips.bio>", key: "RESEND_KEY_BIO" },
  // 11-30, the user: "你换 peng@neu.rip 再发一次呢" (Alibaba put yipeng@neu.rip in spam)
  "peng@neu.rip": { from: "Peng <peng@neu.rip>", key: "RESEND_KEY" },
  // 11-30, the user: "你用peng@and.bot 再发一次阿里这个邮箱" (and.bot is verified in the same Resend account; the full-access key sends for it)
  "peng@and.bot": { from: "Peng <peng@and.bot>", key: "RESEND_READ_KEY" } };
const senderOf = (s) => SENDERS[s] || SENDERS["neu.rip"];
const REPLY_TO = "yipeng@neu.rip";
const ORIGIN = "https://mail.neu.rip";
const IMG = "https://img.neu.rip/v1/";
const ICON = "https://www.neu.rip/icons/";
const MILES = "10,500";
const FOOT = "You received this because you were invited to NeurIPS 2026 by a person who knows you.";
// pause sending when the last 7 days cross these (Google: keep spam < 0.1%, never 0.3%; bounces > ~2% hurt reputation)
const MAX_COMPLAINT = 0.001, MAX_BOUNCE = 0.10, MIN_FOR_RATES = 50; // bounces 3% → 10% (11-30, the user: "没超过10%都还好，因为基数小")
const WHO = /^(p\d{1,9}|a[0-9a-f]{12}|h[a-z0-9-]{2,30})$/;
const BATCH = /^[a-z0-9][a-z0-9-]{1,40}$/;

const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function hmac(keyBytes, msg) {
  const k = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const hex4 = () => [...crypto.getRandomValues(new Uint8Array(2))].map((b) => b.toString(16).padStart(2, "0")).join("");
const now = () => Date.now();
const json = (o, status = 200) => new Response(JSON.stringify(o, null, 1), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const html = (s, status = 200, extra = {}) => new Response(s, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", ...extra } });

// the /t/ link, as neurips-site/invite.mjs --test --new: a new token per send (<who>.<4 hex>.<sig>) starts the page fresh.
// A handle opens on its own address, an author (p) or portal attendee (a) on www (the site's inviteOf)
const B62 = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
async function shortLink(env, link, hash) {
  for (let k = 0; k < 4; k++) {
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => B62[b % B62.length]).join("");
    const r = await env.DB.prepare("INSERT OR IGNORE INTO short (code, link, token_hash, created) VALUES (?,?,?,?)").bind(code, link, hash, now()).run();
    if (r.meta.changes) return `${ORIGIN}/${code}`;
  }
  return link;
}
// a short address opened: count it, keep it with the send in the archive, forward to the signed link
async function openShort(req, env, ctx, code) {
  const r = await env.DB.prepare("SELECT link, token_hash FROM short WHERE code=?").bind(code).first();
  if (!r) return new Response("not found", { status: 404 });
  ctx.waitUntil((async () => {
    await env.DB.prepare("UPDATE short SET clicks=clicks+1, first_click=COALESCE(first_click,?), last_click=? WHERE code=?").bind(now(), now(), code).run();
    const s = await env.DB.prepare("SELECT resend_id, email, invitee_id FROM send WHERE token_hash=?").bind(r.token_hash).first();
    if (s?.resend_id) await addBehavior(env, { rid: s.resend_id, kind: "mail_link", email: s.email, invitee_id: s.invitee_id, at: new Date().toISOString(), source: "mail.neu.rip", add: true });
  })().catch(() => {}));
  return new Response(null, { status: 302, headers: { location: r.link, "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
}
async function inviteLink(env, who0, door = "i") {
  const who = `${who0}.${hex4()}`;
  const sig = b64u((await hmac(enc.encode(env.INVITE_KEY), `nr-invite-v1:${who}`)).subarray(0, 12));
  const token = `${who}.${sig}`;
  // join key with the neu.rip site's invite_opens (11-23): sha256(token) hex, first 16 chars
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(token)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
  const host = who0[0] === "h" ? `${who0.slice(1)}.neu.rip` : "www.neu.rip";
  // production (11-30, the user: "我们完全是上正式环境了"): the site's invitation door /i/<token>, not the test switch /t/
  // a row may open the test environment instead (content.door = "t"; 11-30, the user: yusen "还是走测试版 有simulation的？这样有更多人")
  return { link: `https://${host}/${door === "t" ? "t" : "i"}/${token}`, who, hash };
}
async function unsubToken(env, email) {
  const e = b64u(enc.encode(email.toLowerCase()));
  return `${e}.${b64u((await hmac(enc.encode(env.INVITE_KEY), `nr-unsub-v1:${email.toLowerCase()}`)).subarray(0, 12))}`;
}
async function unsubEmail(env, tok) {
  const [e, sig] = String(tok).split(".");
  if (!e || !sig) return null;
  let email; try { email = new TextDecoder().decode(fromB64u(e)); } catch { return null; }
  return (await unsubToken(env, email)) === tok ? email.toLowerCase() : null;
}

// ---- rendering (port of 邮件模板/render.py) ----
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
// lighter versions (11-23, Alibaba scored the full mail as event advertising "ad_activity_exhibition"): drop whole blocks, no new wording
//   full   = everything
//   card   = greeting + LoRA card + note + one tap/copy + input bar (no numbers, events, people grid, prompts, app icons, connectors)
//   letter = card without the card picture (also what a person without their own pictures gets)
const cut = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + 1); return i < 0 || j < 0 ? t : t.slice(0, i) + t.slice(j); };
// "scene" (11-30, the user: "其他几个功能也得放上去吧"): every section of the full mail but the people question and its
// picture (no people grid yet); the card picture is their scene (an animated GIF when content.anim is set)
function variantTpl(v) {
  let t = TPL;
  if (v === "scene") return cut(t, "<!-- the question and the 8 people", "{{#vibe}}");
  if (v === "card" || v === "letter") {
    const i = t.indexOf('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="line"');
    if (i > 0) t = t.slice(0, i) + t.slice(t.indexOf("</tr></table>", i) + "</tr></table>".length);
    t = cut(t, "<!-- 3 ·", "<!-- 5 ·");
  }
  if (v === "letter") {
    const i = t.indexOf("<!-- 2 ·"), a = t.indexOf('<a href="{{lora_url}}"', i), b = t.indexOf("</a>", a) + 4;
    if (i > 0 && a > i) t = t.slice(0, a) + t.slice(b);
  }
  return t;
}
function render(data, tpl = TPL) {
  const out = tpl.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, inner) => (data[k] || []).map((it) => render(it, inner)).join(""));
  return out.replace(/\{\{(\w+)\}\}/g, (_, k) => { const v = data[k] == null ? "" : String(data[k]); return k.endsWith("url") || k === "sep" ? v : esc(v); });
}
const stats = (p) => [
  { number: "25,000", label: "invited here", sub: "attendees only", url: p, sep: "" },
  { number: "2,000+", label: "close to your context", url: p, sep: "border-left:1px solid #e6e6e6;" },
  { number: "50+", label: "posters & parties", sub: "to your taste", url: p, sep: "border-left:1px solid #e6e6e6;" },
];
// AI search and connectors as chips (11-30): the network's own search first, then what it can connect (PNGs on img.neu.rip: mail shows no SVG)
// function icons, not the octopus (the user, 11-30: "这些用会议或功能icon 不要用章鱼"): calendar, open book, briefcase (fn-*.png)
const searches = (p) => [["NeurIPS agenda", "agenda"], ["Paper library", "papers"], ["Job Hunter", "jobs"]]
  .map(([name, f]) => ({ name, icon_url: IMG + "fn-" + f + ".png", url: p }));
const connectors = (p) => [["Gmail", "gmail"], ["Google Calendar", "gcal"], ["Outlook", "outlook"], ["Phone calendar", "ics"], ["Luma", "luma"]]
  .map(([name, f]) => ({ name, icon_url: IMG + "conn-" + f + ".png", url: p }));
// the two main messengers as entries of their own (12-01, the user: "把 Set up your agent 变成三个入口：一个是网页，另外两个是主推的 IM"):
// they open a chat with the network's Loop number, the person's wanted code prefilled ("I'm in! <CODE>"), which binds that chat to
// their prebuilt agent (relay wantedClaim); only for people with a code (a bot on prod), others see the web entry alone
const LOOP = "16034518941";
const imsMain = (code) => (/^[A-Z2-9]{6,10}$/.test(String(code || "")) ? [
  { name: "iMessage", bg: "#1f5a3a", fg: "#ffffff", cls: "", tcls: "", icon_url: ICON + "imessage.png", url: `sms:+${LOOP}&body=${encodeURIComponent(`I'm in! ${code}`)}` },
  { name: "WhatsApp", bg: "#eaf5ee", fg: "#1f5a3a", cls: "linkbox", tcls: "green", icon_url: ICON + "whatsapp.png", url: `https://wa.me/${LOOP}?text=${encodeURIComponent(`I'm in! ${code}`)}` },
] : []);
// the messenger chips (12-01, via interface/im): iMessage and WhatsApp open the Loop chat with the code prefilled when the person
// has one; Feishu opens the "a network" bot (external DMs allowed), DingTalk the "a network" org's join page (an internal robot);
// on those two the code is typed by hand, so the line under the chips shows it; WeChat stays on the web link
const FEISHU_BOT = "https://applink.feishu.cn/client/bot/open?appId=cli_ab80fbf5a6389d16";
const DINGTALK_JOIN = "https://h5.dingtalk.com/invite-page/index.html?corpId=ding582c7686d226ef2135c2f4657eb6378f&inviteCode=4kYRwFss1gpCBye&dtaction=os";
const ims = (p, code) => { const m = Object.fromEntries(imsMain(code).map((x) => [x.name, x.url]));
  return [["iMessage", "imessage", m.iMessage || p], ["WhatsApp", "whatsapp", m.WhatsApp || p], ["WeChat", "wechat", p], ["Feishu", "feishu", code ? FEISHU_BOT : p], ["DingTalk", "dingtalk", code ? DINGTALK_JOIN : p]]
    .map(([name, f, url]) => ({ name, icon_url: ICON + f + ".png", url })); };
const agents = (p) => [["Claude", "claude"], ["ChatGPT", "chatgpt"], ["QwenWork", "qwenwork"], ["Doubao Work", "doubao"], ["WorkBuddy", "workbuddy"],
  ["OpenClaw", "openclaw"], ["OpenCode", "opencode"], ["Hermes", "hermes"], ["Muse", "muse"]].map(([name, f]) => ({ name, icon_url: ICON + f + ".png", url: p }));
const subject = (call, focus) => `${call}, NeurIPS spans ${MILES} miles. ${focus} here`;
// the opening since 11-30 (the user: "按照 有论文的、有找工作意愿的、明确参会的顺序，开始第一句。然后再接会场很分散的情况，放一下做这个项目的要点"):
// d.lead (their paper, else their job search, else their city; written with the content) · the three cities · what neu.rip is
const CITIES = (hero) => `This year NeurIPS is split across Sydney, Atlanta and Paris, ${MILES} miles apart. ${hero} are here, and the people worth meeting may be in another hall, or another city.`;
const POINTS = (src) => `neu.rip is a network for NeurIPS 2026 attendees only, 25,000 invited. Your agent is already drafted from ${src === "profile" ? "your profile" : "your public papers and pages"}, and it finds the people, posters and parties that fit you across all three cities. Nothing is shared until you join, and you decide what it says.`;
// v2 (11-30, the user on the drafts: "这个太程式化了…第二段…应该是共鸣一下，讲一下自己，说明为什么做这个东西…第三段…变成 bullet points 把功能点列出来"):
// the lead (written per person), a paragraph from Peng on why neu.rip exists, then what it does as bullets
const ABOUT = `I'm Peng. NeurIPS is where I meet the people whose work I've been reading all year, and this year that got harder: the conference is split across Sydney, Atlanta and Paris, ${MILES} miles apart, and the person you most want to talk to may be on another continent. So I built neu.rip, to make those meetings easier to find.`;
// one line each, about 8 words, numbers where we have them (the user, 11-30: "每个点不超过一行 8个词。有数据用数据 attendee我们邀请2.5万人")
const BULLETS = (d) => [
  "Your own agent, private until you join",
  `${d.hero}, across three cities`,
  "25,000 attendees invited",
  "In iMessage, WhatsApp, WeChat, Claude or ChatGPT",
];
// v3 (11-30, the user on the drafts: at most six lines; their own link first; one line on how many people their work could
// meet (the key point, never the full title, no time or place); one line on why Peng built it; networking opens 48 hours
// before, until then what they can do; their paper and job search go into "Vibe you might like" as content.vibe)
const WHY3 = "I'm Peng. I built neu.rip because NeurIPS is split across three cities this year, and the right people are easy to miss.";
// v3 after the user's next notes (11-30: "I'm Peng, 后面就是说两句自己做agent 让不同im 不同性格的人，都能遇到就好…不要说真实networking什么时候开始，还是四条核心功能就好";
// "这里增加我的instagent主页链接"): Peng links to his own page; four core features, one line each
const ME = { name: "Peng", tail: " here, at the Sydney venue" /* the user, 11-30: "Peng here, at the Sydney venue." */, url: "https://peng.insta.gent", rest: "I built an open project for quiet but resonant networking." }; // the user, 11-30: 太啰嗦了; then "an open project for … quiet but resonant networking", as text under the animation (never on the picture)
const CORE = ["Meet people close to your work", "Posters and parties picked for you", "25,000 attendees invited", "In iMessage, WhatsApp, WeChat, Claude or ChatGPT"];
const NET3 = "Real networking opens 48 hours before the conference. Until then you can:";
const DO3 = ["Set up your context ahead of time", "Look up sessions, papers and people", "Match with early users near your work"];
const v3 = (d) => d.lead && d.style === "v3";
// the user's first line (11-30): "Hi Kai, NeurIPS ’26 spans three cities and 10,500 miles. Yet 1,100+ deep RL researchers are within reach."
// the count and topic come from the subject ("…: <count topic> here"), so the two always agree
const lead3 = (call, d) => { if (d.lead_line) return String(d.lead_line).replace("{call}", call); // a first line written by hand (11-30, the user: "开头是 Hi Peng，See you with 730+ researchers here")
  const m = String(d.subj || "").match(/(?:: |, with )(.+) here$/); return m ? `Hi ${call}, NeurIPS \u201926 spans three cities and ${MILES} miles. Yet ${m[1]} are within reach.` : d.lead; }; // "…: N topic here" or, since 11-30, "Hi X, it's Peng at NeurIPS Sydney, with N topic here"
const boldName = (t, call) => { const h = `Hi ${call}`; return String(t).startsWith(h) ? { pre: "Hi ", name: call, text: String(t).slice(h.length) } : { pre: "", name: "", text: t }; };
const v2 = (d) => d.lead && d.style !== "v1" && d.style !== "v3";
const openingOf = (call, d) => !d.lead ? opening(call, d.hero) : v3(d) ? `${ME.name} (${ME.url})${ME.tail}. ${ME.rest}` : v2(d) ? [d.lead, ABOUT, BULLETS(d).map((b) => "- " + b).join("\n")].join("\n\n") : [d.lead, CITIES(d.hero), POINTS(d.src)].join("\n\n");
const opening = (call, hero) => `Hi ${call}, NeurIPS is 3 cities and ${MILES} miles apart. ${hero} are here. This is a network to find signals above the hype.`;

// d = content (focus, hero, note, alt, q, people, vibe, prompts, footer, img: picture name prefix); key = the picture prefix fallback
function mailData(call, d, key, link, unsubUrl) {
  const im = d.img || key;
  return {
    // d.subj: the per-person subject written with the content (11-30, the user: "<name>, see you with <count in their direction>", ≤ 8 words)
    subject: d.subject_text || d.subj || subject(call, d.focus), preheader: "Signal above the hype. 25,000 attendees invited; 50+ sessions and parties that fit you.",
    hero_body: d.opening_text || openingOf(call, d), stats: stats(link), ims: ims(link, imsMain(d.code).length ? d.code : null), im_code: imsMain(d.code).length ? [{ code: d.code }] : [], agents: agents(link),
    page_url: link, lora_url: link, tools_url: link, people_q_url: link,
    lora_img_url: IMG + (d.anim || `${im}-lora-q.png`), people_img_url: IMG + `${im}-people.jpg`, tools_img_url: IMG + "tools-q.png",
    lora_alt: d.alt || "Your LoRA", people_alt: d.people || "", people_q: d.q || "", people_note: "",
    lora_note_a: v3(d) ? `Built from ${d.src === "profile" ? "your profile" : "your public papers and pages"}. ` : d.note || "Built from your public papers and pages. ", lora_note_green: "None of it is shared with anyone", lora_note_c: " in the network ",
    lora_note_green2: "unless you join", lora_note_d: ". If you do, you curate what it says.",
    vibe_title: "Vibe you might like", vibe_meta: "50+",
    // v2 (12-01, the user's screenshot of the old question + 8 people: "就是这样但是卡片变成了现在的推荐卡片gif风格"; names: "只有场景图+一句话"):
    // their first question as a bubble, then up to 8 matched people as scene picture + one line (<id>-people2.jpg); v1 picture as fallback
    people_vibe: !v3(d) ? [] : Number(d.people2) >= 4 ? [{ url: link, img_url: IMG + `${im}-people2.jpg`, qs: [{ q: (d.prompts || [])[0] || `Who here works near ${d.focus || "my work"}?` }], ts: [] }]
      : Number(d.people) >= 4 ? [{ url: link, img_url: IMG + `${im}-people.jpg`, qs: [], ts: [{ title: `${d.people} people here whose work meets yours` }] }] : [],
    vibe: (d.vibe || []).map(([kind, when, title, where]) => ({ kind, when: when ? " · " + when : "", title, where, url: link })),
    prompts: (d.prompts || []).map((text) => ({ text, url: link })),
    conn_title: "AI search and connectors", conn_search: "Search what NeurIPS has, in one place.", conn_connect: "Connect your calendar and mail, if you like.",
    searches: searches(link), connectors: connectors(link),
    im_title: "Wherever you prefer", im_stay: "Stay in your messenger. Meaningful mutuals reach you there.",
    im_start: "Start from your own agent. Manage your context and change it any time.",
    tap_text: "Tap to start", copy_hint: "Your sign-in link", copy_note: "Open it on any device to sign in and link your messengers. Anywhere else you\u2019re a visitor.", copy_text: link,
    // their paper(s): [{title, meta, interest}] written with the content (11-30); none = no block
    top_link: v3(d) ? [{ url: link, text: "Join a network \u203a" }] : [], // the user, 11-30: "See who they are 改成 Join a network"
    lora_title: v3(d) ? [{ text: "Your LoRA: set up in 2 mins" }] : [], lora_note: v3(d) ? [] : [{ a: d.note || "Built from your public papers and pages. ", green: "None of it is shared with anyone", c: " in the network ", green2: "unless you join", d: ". If you do, you curate what it says." }],
    footer_data: v3(d) ? [{ text: `Built from ${d.src === "profile" ? "your profile" : "your public papers and pages"}. None of it is shared with anyone in the network unless you join. If you do, you curate what it says.` }] : [],
    lora_cta: v3(d) ? [{ browser_icons: [["Chrome", "br-chrome.png"], ["Edge", "br-edge.png"], ["Safari", "br-safari.png"]].map(([n, f]) => ({ n, u: IMG + f })), /* the user, 12-01: "我要chrome edge safari 三个icon" */ has_ims: imsMain(d.code).length ? [{ ims_main: imsMain(d.code) }] : [], /* the section renders with its own item, so the buttons live inside it */ url: link, copy: String(link).replace(/^https?:\/\//, ""), note: "Open this link on any device: only it signs you in and links your messengers." }] /* a copyable link beside the button, one line under it (12-01, the user: "setup your agent 边上也放一个可以复制的框，下面写，必须用这个链接到浏览器或跨设备，才具有登入和绑定im权限") */ /* the user, 11-30: "Open your agent 改成 Setup Your Agent" */ : [], // something to tap under the picture (the user, 11-30: "LoRa 下面应该至少得有一个可以点击的东西") // a phrase, never the address (the user, 11-30: "这个链接我觉得不能明文")
    hero_first: !d.opening_text && v3(d) ? [{ ...boldName(lead3(call, d), call), top_link: [{ url: link, text: "Join a network \u203a" }] }] : [], // their name in bold (12-01, the user: "对方名字文字加粗一下") // the link closes the first paragraph, no line of its own (the user, 11-30)
    // Peng's line now comes out of the animation (11-30, the user: "I'm Peng. 这句话能不能从动画里出…应该表达是自己做了一个产品"),
    // so it is not in the text; his page moves to the footer, which no longer claims someone who knows them invited them
    hero_me: !d.opening_text && v3(d) ? [ME] : [], // the second paragraph (the user, 11-30: "这不是写在信开头第二段的么")
    footer_by: v3(d) ? [{ name: ME.name, url: ME.url }] : [],
    card_line: [],
    hero_paras: (d.opening_text ? String(d.opening_text).split(/\n\s*\n/) : v3(d) ? [] : v2(d) ? [d.lead, ABOUT] : String(openingOf(call, d)).split(/\n\s*\n/)).map((text) => ({ text: String(text).trim() })).filter((x) => x.text),
    hero_bullets: d.opening_text ? [] : v3(d) ? [] /* the user, 11-30: 这些干脆不要了 */ : v2(d) ? BULLETS(d).map((text) => ({ text })) : [],
    paper_block: !v3(d) && (d.papers || []).length ? [{ paper_head: d.papers.length > 1 ? "Your papers here" : "Your paper here", papers: d.papers.slice(0, 3).map((x) => ({ ...x, url: link })) }] : [],
    input_hint: "Ask about people or sessions", footer_why: v3(d) ? "" : d.footer || FOOT, footer_why_br: v3(d) ? [] : [{}], postal: "neu.rip · independent project", unsubscribe_url: unsubUrl,
  };
}
function mailText(m, link, unsubUrl) {
  const pp = (m.paper_block[0]?.papers || []).map((x) => `${x.title}\n${x.meta}\n${x.interest}`);
  return [...m.hero_first.map((x) => (x.pre || "") + (x.name || "") + x.text), ...m.top_link.length ? [`${m.top_link[0].text.replace(/ \u203a$/, "")}: ${link}`] : [], m.hero_body, ...m.vibe.length ? ["Vibe you might like:\n\n" + m.vibe.map((v) => `${v.kind}${v.when}\n${v.title}${v.where ? "\n" + v.where : ""}`).join("\n\n")] : [], ...pp.length ? [m.paper_block[0].paper_head + ":\n\n" + pp.join("\n\n")] : [], "Open your page: " + link + "\n(Open this link on any device: only it signs you in and links your messengers.)", m.lora_note_a + m.lora_note_green + m.lora_note_c + m.lora_note_green2 + m.lora_note_d,
    (m.footer_by.length ? "neu.rip is an open project by NeurIPS 26 Attendees.\n" : m.footer_why + "\n") + "neu.rip is an independent project and is not affiliated with the NeurIPS Foundation.", "Unsubscribe: " + unsubUrl].join("\n\n");
}

// ---- guards ----
async function guard(env, test) {
  if (test) return null;
  const week = now() - 7 * 86400e3;
  const w = await env.DB.prepare("SELECT COUNT(*) n, SUM(status='bounced') b, SUM(status='complained') c FROM send WHERE test=0 AND channel='resend' AND sent_at>?").bind(week).first();
  const meta = async (k) => (await env.DB.prepare("SELECT v FROM meta WHERE k=?").bind(k).first())?.v || null;
  const setMeta = (k, v) => env.DB.prepare("INSERT INTO meta (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, v).run();
  const line = `last 7 days ${w.n} sent, ${w.b} bounced, ${w.c} complaints`;
  // complaints are a hard stop, nothing resumes them
  if (w.n >= MIN_FOR_RATES && w.c / w.n > MAX_COMPLAINT) return `paused: ${line}`;
  if (w.n >= MIN_FOR_RATES && w.b / w.n > MAX_BOUNCE) {
    // bounces (11-30, the user: "退信率到 10% 再告警。但如果30分钟后没有处理，就继续发"): the first time over the line it alerts the user;
    // after 30 minutes without an answer it sends on, unless the user answered "stop" (the link in the alert) or put the batch on hold
    const since = Number(await meta("guard:since") || 0);
    if (!since) { await setMeta("guard:since", String(now())); await setMeta("guard:ack", ""); await alertGuard(env, w, line).catch((e) => console.log("alert guard", String(e))); return `paused: ${line}; alert sent, sending resumes in 30 minutes unless stopped`; }
    if ((await meta("guard:ack")) === "stop") return `paused: ${line}; stopped by the user`;
    if (now() - since < GUARD_RESUME_MS) return `paused: ${line}; resumes at ${new Date(since + GUARD_RESUME_MS).toISOString()}`;
    return null;
  }
  if (await meta("guard:since")) { await setMeta("guard:since", ""); await setMeta("guard:ack", ""); }
  return null;
}
const GUARD_RESUME_MS = 30 * 60e3;
const guardToken = async (env, since, what) => b64u((await hmac(enc.encode(env.INVITE_KEY), `nr-guard-v1:${what}:${since}`)).subarray(0, 12));
async function alertGuard(env, w, line) {
  const since = Number((await env.DB.prepare("SELECT v FROM meta WHERE k='guard:since'").first())?.v || now());
  const bad = (await env.DB.prepare("SELECT s.email, e.detail FROM send s JOIN event e ON e.send_id=s.id WHERE s.test=0 AND s.channel='resend' AND e.type='email.bounced' ORDER BY e.at DESC LIMIT 12").all()).results
    .map((r) => { let d = {}; try { d = JSON.parse(r.detail); } catch {} return `${r.email}: ${String(d.bounce?.diagnosticCode?.[0] || "").slice(0, 110)}`; });
  const stop = `${ORIGIN}/g/stop/${since}.${await guardToken(env, since, "stop")}`;
  const at = new Date(since + GUARD_RESUME_MS).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const text = `Resend bounce rate is over ${Math.round(MAX_BOUNCE * 100)}%: ${line} (${(100 * w.b / w.n).toFixed(1)}%).\n\nSending continues by itself at ${at} (30 minutes) unless you stop it:\n${stop}\n\nLatest bounces:\n${bad.join("\n")}\n\nOps: ${ORIGIN}/ops`;
  await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_KEY, "content-type": "application/json" },
    body: JSON.stringify({ from: "neu.rip alerts <yipeng@neu.rip>", to: ["aiepeng@gmail.com", "yi.peng@alibaba-inc.com"], subject: `neurip-mail: bounce rate ${(100 * w.b / w.n).toFixed(1)}%, sending resumes at ${at}`, text, tags: [{ name: "kind", value: "alert" }] }) });
}
const pictures = async (env, im) => !!(await env.IMGS.head(`v1/${im}-lora-q.png`)) && !!(await env.IMGS.head(`v1/${im}-people.jpg`));
// which mail a person can get: both pictures = full, only the card picture (e.g. a scene card) = card, none = letter
const bestVariant = async (env, im, anim = null) => (anim && (await env.IMGS.head(`v1/${anim}`))) || (await env.IMGS.head(`v1/${im}-lora-q.png`)) ? ((await env.IMGS.head(`v1/${im}-people.jpg`)) ? "full" : "scene") : "letter";

// one mail, ready to go: who0 = invite identity, key = picture prefix / tag; variant "auto" = full with pictures, else letter
async function compose(env, { who0, key, call, email, data, test, variant = "auto", subjectOverride = null, textOnly = false, batch = null, sender = null, openSid = null }) {
  const im = data.img || key;
  if (variant === "auto") variant = await bestVariant(env, im, data.anim);
  else if (variant === "card" && !(await env.IMGS.head(`v1/${im}-lora-q.png`))) return { error: "picture missing: " + im };
  else if (variant === "full" && !(await pictures(env, im))) return { error: "picture missing: " + im };
  const { link, who, hash } = await inviteLink(env, who0, data.door);
  const unsubUrl = `${ORIGIN}/u/${await unsubToken(env, email)}`;
  // the mail carries a short address of its own (11-30, the user: "带注册token链接，应该是一个更简洁域名吧，为啥要加 t/"): mail.neu.rip/<8>
  // forwards to the signed /t/ link, so the token is never in the mail, and each click is counted
  const short = await shortLink(env, link, hash);
  const m = mailData(call, data, key, short, unsubUrl);
  // mail that does not go through Resend (the Gmail channel) has no Resend open pixel: its own picture, the LoRA GIF, is fetched
  // through mail.neu.rip/o/<send id>/<file>, which counts the open and serves the same file (11-30, the user: "跟踪图是不是可以就是那个lora gif")
  if (openSid && m.lora_img_url && m.lora_img_url.startsWith(IMG)) m.lora_img_url = `${ORIGIN}/o/${openSid}/${m.lora_img_url.slice(IMG.length)}`;
  const tag = (v) => String(v).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 250);
  const body = {
    from: senderOf(sender).from, to: [email], reply_to: REPLY_TO, // diagnostics for tests only (11-23 Alibaba spam): another subject, or plain text without HTML
    subject: test && subjectOverride ? subjectOverride : m.subject, ...(test && textOnly ? {} : { html: render(m, variantTpl(variant)) }), text: mailText(m, link, unsubUrl),
    headers: { "List-Unsubscribe": `<${unsubUrl}>, <mailto:unsubscribe@neu.rip?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    tags: [{ name: "who", value: tag(who0) }, { name: "kind", value: test ? "test" : "invite" }, { name: "variant", value: variant }, ...batch ? [{ name: "batch", value: tag(batch) }] : []],
  };
  return { body, link, who, hash, subject: m.subject, variant, key: senderOf(sender).key };
}
const okEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
async function record(env, s) {
  await env.DB.prepare("INSERT INTO send (id,handle,email,test,token_id,token_hash,resend_id,subject,status,error,sent_at,batch,invitee_id,channel,variant) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(s.id, s.handle, s.email, s.test ? 1 : 0, s.who, s.hash, s.resend_id || null, s.subject, s.status, s.error || null, now(), s.batch || null, s.invitee_id || null, s.channel || "resend", s.variant || null).run();
}
async function resend(env, body, keyName = "RESEND_KEY") {
  if (!env[keyName]) return { ok: false, out: { error: keyName + " not set" } };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env[keyName], "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, out: await r.json().catch(() => ({})) };
}

// the old path: an invitee by handle (yusen and the seven QwenWork testers)
async function sendOne(env, h, { to, test = false, variant = "full", subjectOverride = null, textOnly = false } = {}) {
  const inv = await env.DB.prepare("SELECT * FROM invitee WHERE handle=?").bind(h).first();
  if (!inv) return { ok: false, error: "no invitee " + h };
  const email = String(to || inv.email).trim().toLowerCase();
  if (!okEmail(email)) return { ok: false, error: "bad email" };
  const sup = await env.DB.prepare("SELECT reason FROM suppress WHERE email=?").bind(email).first();
  if (sup) return { ok: false, error: `suppressed (${sup.reason})` };
  const stop = await guard(env, test);
  if (stop) return { ok: false, error: stop };
  const c = await compose(env, { who0: "h" + h, key: h, call: inv.call, email, data: JSON.parse(inv.data), test, variant, subjectOverride, textOnly });
  if (c.error) return { ok: false, error: c.error };
  const { ok, out } = await resend(env, c.body), id = crypto.randomUUID();
  await record(env, { id, handle: h, email, test, who: c.who, hash: c.hash, resend_id: out.id, subject: c.subject, status: ok ? "sent" : "failed", error: ok ? null : JSON.stringify(out).slice(0, 300), invitee_id: "h" + h, variant: c.variant });
  return ok ? { ok: true, id, resend_id: out.id, email, token_id: c.who } : { ok: false, id, error: out };
}

// ---- batches ----
const ROW_COLS = ["name", "call", "email", "grp", "tier", "venue", "channel", "ctx"];
async function putRows(env, batch, b) {
  await env.DB.prepare("INSERT INTO batch (id,title,note,created) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=COALESCE(excluded.title,title), note=COALESCE(excluded.note,note)")
    .bind(batch, b.title || null, b.note || null, now()).run();
  const rows = Array.isArray(b.rows) ? b.rows : [], bad = [];
  const stmts = [];
  for (const r of rows) {
    const id = String(r.invitee_id || "");
    const email = String(r.email || "").trim().toLowerCase();
    if (!WHO.test(id) || !okEmail(email) || !r.name) { bad.push(id || "?"); continue; }
    const ch = r.channel === "alimail" || r.channel === "gmail" ? r.channel : "resend";
    // a row already sent keeps its email and channel; content is written by its own call
    stmts.push(env.DB.prepare(`INSERT INTO mailing (batch,invitee_id,name,call,email,grp,tier,venue,channel,ctx,state,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,'listed',?,?)
      ON CONFLICT(batch,invitee_id) DO UPDATE SET name=excluded.name, call=excluded.call, grp=excluded.grp, tier=excluded.tier, venue=excluded.venue, ctx=excluded.ctx, updated=excluded.updated,
      email=CASE WHEN mailing.send_id IS NULL THEN excluded.email ELSE mailing.email END, channel=CASE WHEN mailing.send_id IS NULL THEN excluded.channel ELSE mailing.channel END`)
      .bind(batch, id, String(r.name).slice(0, 120), String(r.call || r.name).slice(0, 60), email, r.grp || null, r.tier || null, r.venue || null, ch, r.ctx ? JSON.stringify(r.ctx).slice(0, 4000) : null, now(), now()));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { ok: true, batch, written: stmts.length, bad };
}
async function putContent(env, batch, id, b) {
  const row = await env.DB.prepare("SELECT * FROM mailing WHERE batch=? AND invitee_id=?").bind(batch, id).first();
  if (!row) return { error: "no row" };
  const sets = [], vals = [];
  if (b.content !== undefined) {
    if (b.content && (!b.content.focus || !b.content.hero)) return { error: "content needs focus and hero" };
    sets.push("content=?", "state=?"); vals.push(b.content ? JSON.stringify(b.content) : null, row.send_id ? row.state : b.content ? "ready" : "listed");
  }
  if (b.call) { sets.push("call=?"); vals.push(String(b.call).slice(0, 60)); }
  if (b.sender !== undefined && !row.send_id) { sets.push("sender=?"); vals.push(SENDERS[b.sender] && b.sender !== "neu.rip" ? b.sender : null); }
  if (b.state === "skipped" || (b.state === "listed" && !row.send_id)) { sets.push("state=?"); vals.push(b.state); }
  if (b.note !== undefined) { sets.push("note=?"); vals.push(b.note ? String(b.note).slice(0, 500) : null); }
  if (!sets.length) return { error: "nothing to change" };
  await env.DB.prepare(`UPDATE mailing SET ${sets.join(",")}, updated=? WHERE batch=? AND invitee_id=?`).bind(...vals, now(), batch, id).run();
  return { ok: true };
}
// send the batch's ready rows that went out from nowhere yet (Resend, one call each; ~4 a second stays under the team rate limit)
// test copies may try another variant, plain text only, or another sender (11-30, Alibaba spam checks: one thing changed at a time)
async function sendRows(env, batch, { ids = null, limit = 50, test = false, to = null, variant = null, textOnly = false, sender = null } = {}) {
  const stop = await guard(env, test);
  if (stop) return { error: stop };
  // a batch on hold sends nothing real (test copies to the user still go): meta hold:<batch>, set/cleared via POST /admin/mailing/<batch>/hold {on}
  if (!test && (await env.DB.prepare("SELECT v FROM meta WHERE k=?").bind("hold:" + batch).first())?.v === "1") return { error: "batch on hold: " + batch };
  let q = "SELECT * FROM mailing WHERE batch=? AND channel='resend' AND state='ready' AND send_id IS NULL", args = [batch];
  if (test) { q = "SELECT * FROM mailing WHERE batch=? AND content IS NOT NULL"; }
  if (ids) { q += ` AND invitee_id IN (${ids.map(() => "?").join(",")})`; args = args.concat(ids); }
  const rows = (await env.DB.prepare(q + " ORDER BY send_at IS NULL, send_at, invitee_id LIMIT ?").bind(...args, Math.min(Number(limit) || 50, 100)).all()).results;
  const done = [];
  for (const r of rows) {
    const email = test ? String(to || "").trim().toLowerCase() : r.email;
    if (!okEmail(email)) { done.push({ id: r.invitee_id, error: "bad email" }); continue; }
    const sup = !test && (await env.DB.prepare("SELECT reason FROM suppress WHERE email=?").bind(email).first());
    if (sup) { await env.DB.prepare("UPDATE mailing SET state='skipped', note=?, updated=? WHERE batch=? AND invitee_id=?").bind("suppressed: " + sup.reason, now(), batch, r.invitee_id).run(); done.push({ id: r.invitee_id, error: "suppressed" }); continue; }
    const c = await compose(env, { who0: r.invitee_id, key: r.invitee_id, call: r.call, email, data: JSON.parse(r.content), test, batch, sender: test && sender ? sender : r.sender, ...test && variant ? { variant } : {}, textOnly: test && textOnly });
    if (c.error) { done.push({ id: r.invitee_id, error: c.error }); continue; }
    const { ok, out } = await resend(env, c.body, c.key), sid = crypto.randomUUID();
    await record(env, { id: sid, handle: r.invitee_id, email, test, who: c.who, hash: c.hash, resend_id: out.id, subject: c.subject, status: ok ? "sent" : "failed", error: ok ? null : JSON.stringify(out).slice(0, 300), batch, invitee_id: r.invitee_id, variant: c.variant });
    if (ok && !test) await env.DB.prepare("UPDATE mailing SET send_id=?, state='sent', updated=? WHERE batch=? AND invitee_id=?").bind(sid, now(), batch, r.invitee_id).run();
    done.push({ id: r.invitee_id, ok, ...ok ? {} : { error: out } });
    if (!ok && (out.statusCode === 429 || /rate/i.test(out.name || ""))) break;
    await new Promise((res) => setTimeout(res, 250));
  }
  return { ok: true, tried: done.length, sent: done.filter((d) => d.ok).length, results: done };
}
// ---- schedule (11-30, the user: "根据收件人的信息排一下，分组触达，争取都安排在上午 9 点到 10 点之间发出") ----
// each row gets a plan: tz (IANA), wave (1 = first sending day) and slot (minutes after 09:00 local, 0–50); POST …/schedule {start}
// turns it into send_at: the wave's weekday at 09:slot in their own time zone. The cron sends rows whose time has come,
// unless the batch is on hold; alimail rows only get their time, for the user to send by hand.
async function putPlan(env, batch, b) {
  const stmts = (Array.isArray(b.rows) ? b.rows : []).filter((r) => WHO.test(String(r.invitee_id || "")) && r.tz && r.wave >= 1).map((r) =>
    env.DB.prepare("UPDATE mailing SET tz=?, wave=?, slot=?, send_at=NULL, updated=? WHERE batch=? AND invitee_id=? AND send_id IS NULL")
      .bind(String(r.tz), Number(r.wave), Math.max(0, Math.min(59, Number(r.slot) || 0)), now(), batch, String(r.invitee_id)));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { ok: true, planned: stmts.length };
}
// the UTC time of a local wall-clock time in a time zone (Intl only; two passes settle the offset, DST included)
function utcOf(tz, y, mo, d, h, mi) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let t = want;
  for (let k = 0; k < 2; k++) {
    const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    t += want - seen;
  }
  return t;
}
// day n (1-based) of the sending days from start, weekends skipped
function waveDate(start, n) {
  const d = new Date(start + "T00:00:00Z");
  let left = n - 1;
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) left--; }
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}
async function schedule(env, batch, b) {
  if (b.clear) { await env.DB.prepare("UPDATE mailing SET send_at=NULL, updated=? WHERE batch=? AND send_id IS NULL").bind(now(), batch).run(); return { ok: true, cleared: true }; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.start || ""))) return { error: "start: YYYY-MM-DD (the first sending day)" };
  const rows = (await env.DB.prepare("SELECT invitee_id, tz, wave, slot FROM mailing WHERE batch=? AND send_id IS NULL AND tz IS NOT NULL AND wave IS NOT NULL").bind(batch).all()).results;
  const stmts = [], days = {};
  for (const r of rows) {
    const [y, mo, d] = waveDate(b.start, r.wave);
    let at; try { at = utcOf(r.tz, y, mo, d, 9, r.slot || 0); } catch { continue; }
    days[r.wave] = days[r.wave] || `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    stmts.push(env.DB.prepare("UPDATE mailing SET send_at=?, updated=? WHERE batch=? AND invitee_id=?").bind(at, now(), batch, r.invitee_id));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { ok: true, scheduled: stmts.length, waves: days };
}
// the cron: every batch's ready resend rows whose time has come (sendRows refuses a batch on hold)
async function sendDue(env, max = 12) {
  const due = (await env.DB.prepare("SELECT batch, invitee_id FROM mailing WHERE channel='resend' AND state='ready' AND send_id IS NULL AND send_at IS NOT NULL AND send_at<=? ORDER BY send_at LIMIT ?").bind(now(), max).all()).results;
  const by = {};
  for (const r of due) (by[r.batch] = by[r.batch] || []).push(r.invitee_id);
  const out = {};
  for (const [batch, ids] of Object.entries(by)) out[batch] = await sendRows(env, batch, { ids, limit: max });
  return out;
}

// the Alibaba-mailbox group: the mail and its own link, sent by the user from their own mailbox; recorded as a send now
async function manualRow(env, batch, id) {
  const r = await env.DB.prepare("SELECT * FROM mailing WHERE batch=? AND invitee_id=?").bind(batch, id).first();
  if (!r) return { error: "no row" };
  if (!r.content) return { error: "no content yet" };
  if (r.send_id) {
    const s = await env.DB.prepare("SELECT * FROM send WHERE id=?").bind(r.send_id).first();
    return { error: "already handed out", sent_at: s?.sent_at };
  }
  const c = await compose(env, { who0: r.invitee_id, key: r.invitee_id, call: r.call, email: r.email, data: JSON.parse(r.content), test: false, variant: "letter", batch });
  const sid = crypto.randomUUID();
  await record(env, { id: sid, handle: r.invitee_id, email: r.email, test: false, who: c.who, hash: c.hash, subject: c.subject, status: "manual", batch, invitee_id: r.invitee_id, channel: r.channel, variant: c.variant });
  await env.DB.prepare("UPDATE mailing SET send_id=?, state='sent', updated=? WHERE batch=? AND invitee_id=?").bind(sid, now(), batch, id).run();
  return { ok: true, to: r.email, subject: c.subject, link: c.link, text: c.body.text, html: c.body.html };
}

// the Gmail channel (11-30, the user: "阿里和一些商业公司的用aiepeng发"): the mail is composed and recorded here, sent from the user's
// Gmail by the local sender (mail-service/gmail-send.mjs via Composio), which reports back; opens counted by the picture (/o/)
async function gmailRow(env, batch, id) {
  const r = await env.DB.prepare("SELECT * FROM mailing WHERE batch=? AND invitee_id=?").bind(batch, id).first();
  if (!r) return { error: "no row" };
  if (r.channel !== "gmail") return { error: "not a gmail row" };
  if (!r.content) return { error: "no content yet" };
  if (r.send_id) return { error: "already handed out" };
  if ((await env.DB.prepare("SELECT v FROM meta WHERE k=?").bind("hold:" + batch).first())?.v === "1") return { error: "batch on hold: " + batch };
  if (await env.DB.prepare("SELECT reason FROM suppress WHERE email=?").bind(r.email).first()) return { error: "suppressed" };
  const data = JSON.parse(r.content), sid = crypto.randomUUID();
  const c = await compose(env, { who0: r.invitee_id, key: r.invitee_id, call: r.call, email: r.email, data, test: false, variant: await bestVariant(env, data.img || r.invitee_id, data.anim), batch, openSid: sid });
  if (c.error) return c;
  await record(env, { id: sid, handle: r.invitee_id, email: r.email, test: false, who: c.who, hash: c.hash, subject: c.subject, status: "gmail", batch, invitee_id: r.invitee_id, channel: "gmail", variant: c.variant });
  await env.DB.prepare("UPDATE mailing SET send_id=?, state='sent', updated=? WHERE batch=? AND invitee_id=?").bind(sid, now(), batch, id).run();
  return { ok: true, send_id: sid, to: r.email, subject: c.subject, html: c.body.html, text: c.body.text };
}
async function gmailResult(env, sid, b) {
  const s = await env.DB.prepare("SELECT * FROM send WHERE id=? AND channel='gmail'").bind(sid).first();
  if (!s) return { error: "no gmail send" };
  if (b.ok) await env.DB.prepare("UPDATE send SET status='sent', resend_id=COALESCE(resend_id,?), error=NULL WHERE id=?").bind("gmail:" + String(b.id || "").slice(0, 80), sid).run();
  else {
    await env.DB.prepare("UPDATE send SET status='failed', error=? WHERE id=?").bind(String(b.error || "failed").slice(0, 300), sid).run();
    if (b.retry) await env.DB.prepare("UPDATE mailing SET send_id=NULL, state='ready', updated=? WHERE batch=? AND invitee_id=?").bind(now(), s.batch, s.invitee_id).run();
  }
  return { ok: true };
}
async function gmailDue(env, limit = 5) {
  const rows = (await env.DB.prepare("SELECT m.batch, m.invitee_id, m.email, m.send_at FROM mailing m LEFT JOIN meta h ON h.k='hold:'||m.batch WHERE m.channel='gmail' AND m.state='ready' AND m.send_id IS NULL AND m.content IS NOT NULL AND m.send_at IS NOT NULL AND m.send_at<=? AND COALESCE(h.v,'0')<>'1' ORDER BY m.send_at LIMIT ?").bind(now(), Math.min(limit, 20)).all()).results;
  const day = (await env.DB.prepare("SELECT COUNT(*) n FROM send WHERE channel='gmail' AND test=0 AND sent_at>?").bind(now() - 86400e3).first()).n;
  return { rows, sent_24h: day };
}
const NO_MAILBOX = /5\.1\.1\b|5\.1\.10\b|5\.4\.1\b.*(?:Recipient address rejected|Access denied)|user unknown|unknown user|no such user|does not exist|doesn't exist|mailbox unavailable|recipient not found|address rejected: User/i;
async function bounceToGmail(env, sid, why) {
  const s = await env.DB.prepare("SELECT id, batch, invitee_id, email, channel FROM send WHERE id=?").bind(sid).first();
  if (!s || s.channel !== "resend" || !s.batch) return;
  if (NO_MAILBOX.test(why)) { await env.DB.prepare("UPDATE mailing SET note=COALESCE(note,'') || ? WHERE batch=? AND invitee_id=?").bind(" [bounce: no such mailbox, not retried]", s.batch, s.invitee_id).run(); return; }
  const r = await env.DB.prepare("SELECT channel, send_id, note FROM mailing WHERE batch=? AND invitee_id=?").bind(s.batch, s.invitee_id).first();
  if (!r || r.send_id !== sid || /retried by gmail/.test(r.note || "")) return;
  await env.DB.prepare("DELETE FROM suppress WHERE email=? AND reason='bounce'").bind(s.email).run();
  await env.DB.prepare("UPDATE mailing SET channel='gmail', send_id=NULL, state='ready', send_at=?, note=COALESCE(note,'') || ?, updated=? WHERE batch=? AND invitee_id=?")
    .bind(now(), " [resend bounced, retried by gmail]", now(), s.batch, s.invitee_id).run();
}
// an open of a Gmail-channel mail: its picture fetched (Gmail's image proxy fetches it when the mail is opened)
async function openPicture(req, env, ctx, sid, file) {
  ctx.waitUntil((async () => {
    const s = await env.DB.prepare("SELECT id, email, invitee_id, resend_id FROM send WHERE id=?").bind(sid).first();
    if (!s) return;
    await env.DB.prepare("UPDATE send SET mail_open_at=COALESCE(mail_open_at,?), mail_opens=COALESCE(mail_opens,0)+1 WHERE id=?").bind(now(), sid).run();
    await addBehavior(env, { rid: s.resend_id || "send:" + sid, kind: "mail_open", email: s.email, invitee_id: s.invitee_id, at: new Date().toISOString(), source: "mail.neu.rip/o", add: true });
  })().catch(() => {}));
  const o = await env.IMGS.get("v1/" + file);
  if (!o) return new Response("not found", { status: 404 });
  return new Response(o.body, { headers: { "content-type": o.httpMetadata?.contentType || (file.endsWith(".gif") ? "image/gif" : "image/png"), "cache-control": "private, no-cache", "x-robots-tag": "noindex" } });
}

// pull the neu.rip site's link opens / first chat / confirm onto our sends (token_hash), every 10 minutes and on demand
async function syncOpens(env, days = 45) {
  if (!env.NEURIP_OPS_KEY) return { error: "NEURIP_OPS_KEY not set" };
  const since = new Date(now() - days * 86400e3).toISOString().slice(0, 10);
  const r = await fetch("https://www.neu.rip/admin/invite-opens?since=" + since, { headers: { "x-ops-key": env.NEURIP_OPS_KEY, "user-agent": "neurip-mail/1" } });
  if (!r.ok) return { error: "neu.rip invite-opens answered " + r.status };
  const body = await r.json(), rows = Array.isArray(body) ? body : body.rows || [];
  const ts = (s) => (s ? Date.parse(s) || null : null);
  const stmts = rows.filter((o) => o.tok).map((o) => env.DB.prepare(`UPDATE send SET link_open_at=?, link_opens=?, link_scans=?, link_kind=?, chat_at=?, confirm_at=? WHERE token_hash=?`)
    .bind(ts(o.first_open), o.opens || 0, o.scans || 0, o.kind || null, [ts(o.first_act), ts(o.first_chat)].filter(Boolean).sort((a, b) => a - b)[0] || null, ts(o.confirmed), o.tok)); // 互动 = first click or message after opening (12-01, the user: "进入页面有点击或输入就是聊天吧"), first_act from the site, else the first chat
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('opens_synced',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(String(now())).run();
  return { ok: true, rows: rows.length };
}

// one batch with what happened to each row (the join behind /ops and GET /admin/mailing/<batch>)
async function batchRows(env, batch) {
  return (await env.DB.prepare(`SELECT m.invitee_id, m.name, m.call, m.email, m.grp, m.tier, m.venue, m.channel, m.ctx, m.state, m.note, m.content IS NOT NULL has_content, m.tz, m.wave, m.slot, m.send_at, m.sender,
      s.id send_id, s.status, s.error, s.sent_at, s.delivered_at, s.mail_open_at, s.mail_opens, s.link_open_at, s.link_opens, s.link_scans, s.link_kind, s.chat_at, s.confirm_at, s.variant
    FROM mailing m LEFT JOIN send s ON s.id=m.send_id WHERE m.batch=? ORDER BY m.grp, m.tier, m.name`).bind(batch).all()).results;
}
const STEPS = [
  ["名单", (r) => true], ["内容就绪", (r) => r.has_content], ["已发", (r) => !!r.send_id], ["送达", (r) => r.status === "delivered" || !!r.delivered_at || (r.channel === "gmail" && r.status === "sent" && Number(r.sent_at) < Date.now() - 30 * 60e3)], // Gmail has no receipt: sent 30 minutes ago and no bounce notice since counts as delivered (11-30)
 
  ["退信", (r) => r.status === "bounced"], ["投诉", (r) => r.status === "complained"], ["打开邮件", (r) => !!r.mail_open_at],
  ["点开链接", (r) => !!r.link_open_at], ["互动", (r) => !!r.chat_at], ["确认", (r) => !!r.confirm_at],
];
function funnel(rows) { return Object.fromEntries(STEPS.map(([k, f]) => [k, rows.filter(f).length])); }

// ---- /ops: the batch table for the user ----
const OPS_COOKIE = "mops";
async function opsCookie(env) { return b64u((await hmac(enc.encode(String(env.OPS_KEY)), "neurip-mail-ops-v1")).subarray(0, 18)); }
async function opsAuthed(req, env) {
  const c = ((req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${OPS_COOKIE}=([A-Za-z0-9_-]{8,64})`)) || [])[1];
  return !!(env.OPS_KEY && c && c === (await opsCookie(env)));
}
const CSS = `:root{color-scheme:light dark;--fg:#111;--mut:#6b6b6b;--line:#e6e6e6;--bg:#fff;--chip:#f4f4f4;--ok:#1f5a3a;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--fg:#ececec;--mut:#9a9a9a;--line:#2e2e2e;--bg:#161616;--chip:#222;--ok:#6fbf8f;--bad:#f28b82}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif}
main{max-width:1280px;margin:0 auto;padding:24px 16px 64px}h1{font-size:20px;font-weight:600;margin:0 0 16px}h2{font-size:15px;font-weight:600;margin:28px 0 8px}
a{color:inherit}table{border-collapse:collapse;width:100%}th,td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;white-space:nowrap}
th{font-weight:500;color:var(--mut);font-size:12px;position:sticky;top:0;background:var(--bg)}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
.mut{color:var(--mut)}.ok{color:var(--ok)}.bad{color:var(--bad)}.chip{display:inline-block;padding:1px 8px;border-radius:999px;background:var(--chip);font-size:12px;margin-right:4px}
.bar{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}.bar input,.bar select{font:inherit;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg)}
.wrap{overflow-x:auto}td.w{white-space:normal;max-width:260px}`;
const shell = (title, body) => `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style><body><main>${body}</main></body></html>`;
const fmt = (t) => (t ? new Date(t).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "");
function funnelTable(groups) {
  const head = `<tr><th>组</th>${STEPS.map(([k]) => `<th class="n">${k}</th>`).join("")}</tr>`;
  const rows = groups.map(([label, rs]) => { const f = funnel(rs); return `<tr><td>${esc(label)}</td>${STEPS.map(([k]) => `<td class="n">${f[k] || ""}</td>`).join("")}</tr>`; }).join("");
  return `<div class="wrap"><table>${head}${rows}</table></div>`;
}
// by channel (11-30, the user: "你在dash里也分开一下渠道"): what each way of sending did, as counts and as a share of what was sent
function channelTable(rows) {
  const name = (r) => (r.channel === "alimail" ? "阿里邮箱" : r.channel === "gmail" ? "Gmail" : "Resend");
  const f = (rs, k) => rs.filter(STEPS.find((x) => x[0] === k)[1]).length;
  const cols = ["已发", "送达", "退信", "打开邮件", "点开链接", "互动", "确认"];
  const pc = (n, d) => (d ? ` <span class="mut">${(100 * n / d).toFixed(0)}%</span>` : "");
  const line = (label, rs) => { const sent = f(rs, "已发"); return `<tr><td>${esc(label)}</td><td class="n">${rs.length}</td>${cols.map((k) => { const n = f(rs, k); return `<td class="n">${n || ""}${k === "已发" ? "" : n ? pc(n, sent) : ""}</td>`; }).join("")}</tr>`; };
  const names = [...new Set(rows.map(name))].sort();
  return `<div class="wrap"><table><tr><th>渠道</th><th class="n">名单</th>${cols.map((k) => `<th class="n">${k}</th>`).join("")}</tr>${names.map((n) => line(n, rows.filter((r) => name(r) === n))).join("")}${line("合计", rows)}</table></div>
  <div class="mut">百分比 = 占该渠道已发的比例。Gmail 没有送达回执：发出 30 分钟内没收到退信，就按送达计；打开靠邮件里的动图，点击靠短链接。</div>`;
}
function ctxCell(c) {
  if (!c) return "";
  let o; try { o = JSON.parse(c); } catch { return ""; }
  const p = o.plat || {};
  return [o.base ? `<span class="chip">论文 ${o.base}</span>` : "", ...Object.entries(p).map(([k, v]) => `<span class="chip">${esc(k)} ${v}</span>`), o.avatar ? `<span class="chip">头像</span>` : "", o.cv ? `<span class="chip">简历</span>` : ""].join("");
}
async function opsBatch(env, batch) {
  const b = await env.DB.prepare("SELECT * FROM batch WHERE id=?").bind(batch).first();
  if (!b) return html(shell("没有这个批次", `<p>没有这个批次</p>`), 404);
  const rows = await batchRows(env, batch);
  const synced = (await env.DB.prepare("SELECT v FROM meta WHERE k='opens_synced'").first())?.v;
  const by = (f) => { const m = new Map(); for (const r of rows) { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m.entries()].sort(); };
  const groups = [["全部", rows], ...by((r) => `${r.grp || "-"}${r.tier && r.tier !== "CV" ? " · " + r.tier : ""}`), ...by((r) => `${r.channel === "alimail" ? "阿里邮箱" : r.channel === "gmail" ? "Gmail" : "Resend"}`), ...by((r) => r.wave ? `第 ${r.wave} 天` : "未排期")];
  const hold = (await env.DB.prepare("SELECT v FROM meta WHERE k=?").bind("hold:" + batch).first())?.v === "1";
  // when: their own 09:xx and the same moment in Beijing; before a start date is set, only the wave and the local slot
  const local = (ms, tz) => { try { return new Intl.DateTimeFormat("zh-CN", { timeZone: tz, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms)); } catch { return ""; } };
  const when = (r) => !r.wave ? "" : r.send_at ? `${local(r.send_at, r.tz)} <span class="mut">当地</span><div class="mut">北京 ${local(r.send_at, "Asia/Shanghai")} · 第 ${r.wave} 天</div>`
    : `第 ${r.wave} 天 09:${String(r.slot || 0).padStart(2, "0")} <span class="mut">当地</span>`;
  const st = (r) => r.status === "bounced" ? `<span class="bad">退信</span>` : r.status === "complained" ? `<span class="bad">投诉</span>` : r.status === "failed" ? `<span class="bad">失败</span>`
    : r.status === "gmail" ? "Gmail 发送中" : r.channel === "gmail" && r.status === "sent" ? "Gmail 已发" : r.status === "manual" ? "手动" : r.status === "delivered" || r.delivered_at ? `<span class="ok">送达</span>` : r.status === "sent" ? "已发" : r.state === "skipped" ? `<span class="mut">跳过</span>` : r.has_content ? "就绪" : `<span class="mut">无内容</span>`;
  const list = rows.map((r) => `<tr data-q="${esc(`${r.name} ${r.email} ${r.invitee_id} ${r.grp} ${r.tier}`.toLowerCase())}" data-s="${r.confirm_at ? "confirm" : r.chat_at ? "chat" : r.link_open_at ? "link" : r.mail_open_at ? "open" : r.send_id ? "sent" : r.has_content ? "ready" : "none"}">
    <td><a href="/ops/${esc(batch)}/${esc(r.invitee_id)}">${esc(r.name)}</a><div class="mut">${esc(r.invitee_id)}${r.sender ? " · " + esc(r.sender) : ""}</div></td><td>${esc(r.email)}</td><td>${esc(r.grp || "")}${r.tier ? ` · ${esc(r.tier)}` : ""}<div class="mut">${esc(r.venue || "")}</div></td>
    <td class="w">${ctxCell(r.ctx)}</td><td>${when(r)}<div class="mut">${esc(r.tz || "")}</div></td><td>${st(r)}${r.note ? `<div class="mut">${esc(r.note)}</div>` : ""}</td><td>${fmt(r.sent_at)}</td><td>${fmt(r.mail_open_at)}${r.mail_opens > 1 ? ` <span class="mut">×${r.mail_opens}</span>` : ""}</td>
    <td>${fmt(r.link_open_at)}${r.link_opens > 1 ? ` <span class="mut">×${r.link_opens}</span>` : ""}${r.link_kind ? ` <span class="mut">${esc(r.link_kind)}</span>` : ""}</td><td>${fmt(r.chat_at)}</td><td>${fmt(r.confirm_at)}</td></tr>`).join("");
  const body = `<h1>${esc(b.title || batch)}</h1><div class="mut">${esc(batch)} · ${rows.length} · 链接同步 ${fmt(Number(synced) || 0)}</div>${hold ? `<p class="bad">暂停中：这批不会发出</p>` : ""}
  <h2>按渠道</h2>${channelTable(rows)}
  <h2>进度</h2>${funnelTable(groups)}
  <h2>名单</h2><div class="bar"><input id="q" placeholder="名字 / 邮箱 / 组" autocomplete="off"><select id="s"><option value="">全部</option><option value="none">无内容</option><option value="ready">就绪</option><option value="sent">已发</option><option value="open">打开邮件</option><option value="link">点开链接</option><option value="chat">互动</option><option value="confirm">确认</option></select></div>
  <div class="wrap"><table id="t"><tr><th>人</th><th>邮箱</th><th>组</th><th>上下文</th><th>计划发出</th><th>状态</th><th>发出</th><th>打开邮件</th><th>点开链接</th><th>互动</th><th>确认</th></tr>${list}</table></div>
  <script>const q=document.getElementById("q"),s=document.getElementById("s"),order=["none","ready","sent","open","link","chat","confirm"];
  function f(){const v=q.value.trim().toLowerCase(),w=s.value;for(const tr of document.querySelectorAll("#t tr[data-q]")){const ok=(!v||tr.dataset.q.includes(v))&&(!w||(["none","ready"].includes(w)?tr.dataset.s===w:order.indexOf(tr.dataset.s)>=order.indexOf(w)));tr.style.display=ok?"":"none";}}
  q.oninput=f;s.onchange=f;</script>`;
  return html(shell(b.title || batch, body));
}
// one person's mail, editable (11-30, the user: "我会尽量修改邮件正文"): sender, subject and opening; empty = the generated text.
// Saved at once into mailing (content.subject_text / opening_text, sender); the preview below is the mail as it will go.
async function opsRow(req, env, batch, id, sub) {
  const r = await env.DB.prepare("SELECT * FROM mailing WHERE batch=? AND invitee_id=?").bind(batch, id).first();
  if (!r) return html(shell("没有这个人", "<p>没有这个人</p>"), 404);
  const d = r.content ? JSON.parse(r.content) : null;
  const sample = `${ORIGIN}/Xk7mP2qa`;
  if (sub === "preview") {
    if (!d) return html(shell("无内容", "<p class=\"mut\">还没有内容</p>"));
    const m = mailData(r.call, d, id, sample, `${ORIGIN}/u/PREVIEW`);
    return html(render(m, variantTpl(await bestVariant(env, d.img || id, d.anim))));
  }
  let saved = "";
  if (req.method === "POST") {
    const f = await req.formData().catch(() => null);
    if (r.send_id) saved = "已发出，不能再改";
    else if (!d) saved = "还没有内容";
    else {
      const subj = String(f?.get("subject") || "").trim().slice(0, 200), open = String(f?.get("opening") || "").trim().slice(0, 2000);
      const snd = SENDERS[String(f?.get("sender") || "")] ? String(f.get("sender")) : "neu.rip";
      if (subj) d.subject_text = subj; else delete d.subject_text;
      if (open) d.opening_text = open; else delete d.opening_text;
      await env.DB.prepare("UPDATE mailing SET content=?, sender=?, updated=? WHERE batch=? AND invitee_id=?").bind(JSON.stringify(d), snd === "neu.rip" ? null : snd, now(), batch, id).run();
      return new Response(null, { status: 303, headers: { location: `/ops/${batch}/${id}?saved=1` } });
    }
  }
  if (new URL(req.url).searchParams.get("saved")) saved = "已保存";
  const m = d ? mailData(r.call, { ...d, subject_text: null, opening_text: null }, id, sample, `${ORIGIN}/u/PREVIEW`) : null;
  const cur = r.sender || "neu.rip", lock = r.send_id ? " disabled" : "";
  const local = (ms, tz) => { try { return new Intl.DateTimeFormat("zh-CN", { timeZone: tz, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms)); } catch { return ""; } };
  const body = `<p><a href="/ops/${esc(batch)}">← ${esc(batch)}</a></p><h1>${esc(r.name)}</h1>
  <div class="mut">${esc(r.email)} · ${esc(r.grp || "")}${r.tier ? " · " + esc(r.tier) : ""} · ${esc(r.tz || "")}${r.wave ? ` · 第 ${r.wave} 天 ${r.send_at ? local(r.send_at, r.tz) : "09:" + String(r.slot || 0).padStart(2, "0")} 当地` : ""}</div>
  ${saved ? `<p class="${saved === "已保存" ? "ok" : "bad"}">${esc(saved)}</p>` : ""}
  ${d ? `<form method="post" style="margin:16px 0;display:grid;gap:10px;max-width:720px">
    <label>发件人 <select name="sender"${lock}>${Object.entries(SENDERS).map(([k, v]) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(v.from)}</option>`).join("")}</select></label>
    <label>标题<br><input name="subject" value="${esc(d.subject_text || "")}" placeholder="${esc(m.subject)}" style="width:100%;font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg)"${lock}></label>
    <label>开头<br><textarea name="opening" rows="5" placeholder="${esc(m.hero_body)}" style="width:100%;font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg)"${lock}>${esc(d.opening_text || "")}</textarea></label>
    <div class="mut">留空 = 用生成的文字（灰色那句）</div>
    <div><button${lock} style="font:inherit;padding:7px 18px;border-radius:999px;border:1px solid var(--line);background:var(--fg);color:var(--bg)">保存</button></div>
  </form>
  <iframe src="/ops/${esc(batch)}/${esc(id)}/preview" style="width:100%;max-width:720px;height:1100px;border:1px solid var(--line);border-radius:12px;background:#fff"></iframe>` : `<p class="mut">还没有内容</p>`}`;
  return html(shell(r.name, body));
}
async function ops(req, env, url) {
  if (url.pathname === "/ops/login" && req.method === "POST") {
    const f = await req.formData().catch(() => null), k = String(f?.get("k") || "");
    const a = enc.encode(k), b = enc.encode(String(env.OPS_KEY || ""));
    let diff = a.length ^ b.length; for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
    if (!env.OPS_KEY || diff) return html(shell("mail.neu.rip", `<form method="post" action="/ops/login"><div class="bar"><input name="k" type="password" placeholder="ops key" autofocus><button>→</button></div><p class="bad">✕</p></form>`), 401);
    return new Response(null, { status: 303, headers: { location: "/ops", "set-cookie": `${OPS_COOKIE}=${await opsCookie(env)}; Path=/ops; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict` } });
  }
  if (!(await opsAuthed(req, env))) return html(shell("mail.neu.rip", `<form method="post" action="/ops/login"><div class="bar"><input name="k" type="password" placeholder="ops key" autofocus><button>→</button></div></form>`));
  const p = url.pathname.split("/").filter(Boolean);
  if (p[1] && BATCH.test(p[1]) && p[2] && WHO.test(p[2])) return opsRow(req, env, p[1], p[2], p[3]);
  if (p[1] && BATCH.test(p[1])) return opsBatch(env, p[1]);
  const bs = (await env.DB.prepare("SELECT b.id, b.title, b.created, COUNT(m.invitee_id) n, SUM(m.send_id IS NOT NULL) sent FROM batch b LEFT JOIN mailing m ON m.batch=b.id GROUP BY b.id ORDER BY b.created DESC").all()).results;
  const list = bs.map((b) => `<tr><td><a href="/ops/${esc(b.id)}">${esc(b.title || b.id)}</a><div class="mut">${esc(b.id)}</div></td><td class="n">${b.n}</td><td class="n">${b.sent || 0}</td><td>${fmt(b.created)}</td></tr>`).join("");
  return html(shell("mail.neu.rip", `<h1>邮件批次</h1><table><tr><th>批次</th><th class="n">人数</th><th class="n">已发</th><th>建立</th></tr>${list}</table>`));
}

// ---- Resend webhook (Svix signature) ----
// mail to Peng's own addresses goes on to his Gmail, the sender as reply-to, body and attachments as they came; a full copy is
// kept in the archive (ARC inbound), past Resend's retention (11-30, the user: "每封发到 yipeng@neu.rip 的信都自动转发到
// aiepeng@gmail.com，保留原发件人和正文…可以"). dmarc@ and unsubscribe@ stay here
const FWD_TO = "aiepeng@gmail.com";
async function forwardInbound(env, ev) {
  const to = (ev.data?.to || []).map(String);
  if (!to.some((t) => /(?:^|<|\s)(?:yipeng|peng)@neu\.rip/i.test(t))) return;
  const id = ev.data?.email_id;
  if (!id || !env.RESEND_READ_KEY || !env.RESEND_KEY) return;
  const h = { authorization: "Bearer " + env.RESEND_READ_KEY };
  const m = await (await fetch(`https://api.resend.com/emails/receiving/${id}`, { headers: h })).json();
  const atts = m.attachments?.length ? ((await (await fetch(`https://api.resend.com/emails/receiving/${id}/attachments`, { headers: h })).json()).data || []) : [];
  const from = String(m.from || ev.data?.from || ""), addr = from.match(/[^<\s"]+@[^>\s"]+/)?.[0] || "";
  const name = (from.replace(/<[^>]*>/, "").replace(/"/g, "").trim() || addr || "someone").slice(0, 60);
  await env.ARC.prepare("CREATE TABLE IF NOT EXISTS inbound (id TEXT PRIMARY KEY, at TEXT, from_addr TEXT, to_addr TEXT, subject TEXT, html TEXT, text TEXT, attachments TEXT, forwarded TEXT)").run();
  await env.ARC.prepare("INSERT OR IGNORE INTO inbound (id,at,from_addr,to_addr,subject,html,text,attachments) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id, m.created_at || new Date().toISOString(), from, to.join(", "), m.subject || "", String(m.html || "").slice(0, 400000), String(m.text || "").slice(0, 200000), JSON.stringify(atts.map((a) => ({ filename: a.filename, type: a.content_type, size: a.size })))).run();
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_KEY, "content-type": "application/json" }, body: JSON.stringify({
    from: `"${name.replace(/["\\<>]/g, "").trim()} via neu.rip" <yipeng@neu.rip>`, to: [FWD_TO], ...addr ? { reply_to: [addr] } : {},
    subject: m.subject || "(no subject)", ...m.html ? { html: m.html } : {}, text: m.text || (m.html ? undefined : `(empty) from ${from} to ${to.join(", ")}`),
    ...atts.length ? { attachments: atts.filter((a) => a.download_url).map((a) => ({ filename: a.filename, path: a.download_url })) } : {},
    tags: [{ name: "kind", value: "forward" }] }) });
  const out = await r.json().catch(() => ({}));
  await env.ARC.prepare("UPDATE inbound SET forwarded=? WHERE id=?").bind(r.ok ? out.id || "ok" : "failed: " + JSON.stringify(out).slice(0, 200), id).run();
}
async function webhook(req, env) {
  const raw = await req.text();
  const id = req.headers.get("svix-id"), ts = req.headers.get("svix-timestamp"), sigs = req.headers.get("svix-signature") || "";
  if (!id || !ts || Math.abs(now() / 1000 - Number(ts)) > 600) return new Response("stale", { status: 400 });
  const secret = fromB64u(String(env.WEBHOOK_SECRET).replace(/^whsec_/, "").replace(/\+/g, "-").replace(/\//g, "_"));
  const expect = btoa(String.fromCharCode(...(await hmac(secret, `${id}.${ts}.${raw}`))));
  if (!sigs.split(" ").some((s) => s.split(",")[1] === expect)) return new Response("bad signature", { status: 401 });
  const ev = JSON.parse(raw), type = ev.type, rid = ev.data?.email_id;
  // the archive keeps every event of the Resend team, ours or not, before anything below returns
  try { await archiveWebhook(env, id, ev); } catch (e) { console.log("archive webhook", String(e)); }
  const s = rid ? await env.DB.prepare("SELECT id,email FROM send WHERE resend_id=?").bind(rid).first() : null;
  // opens of mail that is not ours (other projects on the same Resend account) are not kept
  if (type === "email.opened" || type === "email.clicked") {
    if (s && type === "email.opened") await env.DB.prepare("UPDATE send SET mail_open_at=COALESCE(mail_open_at,?), mail_opens=COALESCE(mail_opens,0)+1 WHERE id=?").bind(now(), s.id).run();
    return new Response("ok");
  }
  const detail = JSON.stringify({ bounce: ev.data?.bounce, to: ev.data?.to }).slice(0, 500);
  const ins = await env.DB.prepare("INSERT OR IGNORE INTO event (id,send_id,resend_id,type,at,detail) VALUES (?,?,?,?,?,?)").bind(id, s?.id || null, rid || null, type, now(), detail).run();
  if (!ins.meta.changes) return new Response("dup");
  // a reply or an unsubscribe request by mail (to yipeng@ / unsubscribe@neu.rip): an unsubscribe is honoured at once
  if (type === "email.received") {
    const from = String(ev.data?.from || "").match(/[^<\s]+@[^>\s]+/)?.[0]?.toLowerCase();
    const toUnsub = (ev.data?.to || []).some((t) => /unsubscribe@neu\.rip/i.test(t)) || /^\s*unsubscribe\b/i.test(ev.data?.subject || "");
    if (from && toUnsub) await env.DB.prepare("INSERT OR IGNORE INTO suppress (email,reason,at) VALUES (?,?,?)").bind(from, "unsubscribe", now()).run();
    const last = from ? await env.DB.prepare("SELECT resend_id, invitee_id FROM send WHERE email=? AND resend_id IS NOT NULL ORDER BY sent_at DESC LIMIT 1").bind(from).first() : null;
    if (last) await addBehavior(env, { rid: last.resend_id, kind: toUnsub ? "unsubscribe" : "reply", email: from, invitee_id: last.invitee_id, at: ev.created_at || new Date().toISOString(),
      detail: String(ev.data?.subject || "").slice(0, 200), source: "mail", add: true }).catch(() => {});
    await env.DB.prepare("UPDATE event SET detail=? WHERE id=?").bind(JSON.stringify({ from, subject: ev.data?.subject, unsubscribe: toUnsub }).slice(0, 500), id).run();
    if (!toUnsub) try { await forwardInbound(env, ev); } catch (e) { console.log("forward inbound", String(e)); }
    return new Response("ok");
  }
  const status = { "email.delivered": "delivered", "email.delivery_delayed": "delayed", "email.bounced": "bounced", "email.complained": "complained",
    "email.failed": "failed", "email.suppressed": "failed" }[type];
  if (s && status) {
    // a later delivered never overwrites a bounce or complaint
    await env.DB.prepare("UPDATE send SET status=?, last_event_at=? WHERE id=? AND status NOT IN ('bounced','complained')").bind(status, now(), s.id).run();
    if (status === "delivered") await env.DB.prepare("UPDATE send SET delivered_at=COALESCE(delivered_at,?) WHERE id=?").bind(now(), s.id).run();
  }
  const to = (s?.email || ev.data?.to?.[0] || "").toLowerCase();
  const permanent = type === "email.bounced" && !/transient|temporary/i.test(JSON.stringify(ev.data?.bounce || {}));
  if (to && (type === "email.complained" || permanent)) {
    await env.DB.prepare("INSERT OR IGNORE INTO suppress (email,reason,at) VALUES (?,?,?)").bind(to, type === "email.complained" ? "complaint" : "bounce", now()).run();
  }
  // a Resend invitation turned away goes once more from the user's Gmail (11-30, the user: "如果resend被退的，就用gmail再发一次"),
  // unless the address itself does not exist there (5.1.1 / 5.1.10 / user unknown / Exchange's 5.4.1 "Recipient address rejected:
  // Access denied", its directory check): Gmail would bounce the same and only cost the user's account
  if (permanent && s) try { await bounceToGmail(env, s.id, JSON.stringify(ev.data?.bounce || {})); } catch (e) { console.log("bounce to gmail", String(e)); }
  return new Response("ok");
}

// ---- unsubscribe ----
const page = (body) => html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>neu.rip</title>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:420px;margin:64px auto;padding:0 16px;color:#111;line-height:1.5">${body}</body>`);
async function unsub(req, env, tok) {
  const email = await unsubEmail(env, tok);
  if (!email) return page("<p>This link is not valid.</p>");
  if (req.method === "POST") {
    await env.DB.prepare("INSERT OR REPLACE INTO suppress (email,reason,at) VALUES (?,?,?)").bind(email, "unsubscribe", now()).run();
    const last = await env.DB.prepare("SELECT resend_id, invitee_id FROM send WHERE email=? AND resend_id IS NOT NULL ORDER BY sent_at DESC LIMIT 1").bind(email).first();
    if (last) await addBehavior(env, { rid: last.resend_id, kind: "unsubscribe", email, invitee_id: last.invitee_id, at: new Date().toISOString(), source: "unsubscribe-page" }).catch(() => {});
    return page(`<p>Done. ${esc(email)} will get no more mail from neu.rip.</p>`);
  }
  return page(`<p>Stop mail from neu.rip to ${esc(email)}?</p><form method="post"><button style="font:inherit;padding:10px 18px;border-radius:999px;border:1px solid #111;background:#111;color:#fff">Unsubscribe</button></form>`);
}

// ---- admin ----
const authed = (req, env) => env.OPS_KEY && req.headers.get("authorization") === "Bearer " + env.OPS_KEY;
async function admin(req, env, url) {
  const p = url.pathname.split("/").filter(Boolean); // admin, …
  if (p[1] === "invitee" && p[2] && req.method === "PUT") {
    const b = await req.json(), h = p[2].toLowerCase();
    if (!/^[a-z0-9-]{2,30}$/.test(h) || !b.call || !b.email || !b.data?.focus || !b.data?.hero) return json({ error: "need call, email, data.focus, data.hero" }, 400);
    await env.DB.prepare("INSERT INTO invitee (handle,call,email,data,inviter,created,updated) VALUES (?,?,?,?,?,?,?) ON CONFLICT(handle) DO UPDATE SET call=excluded.call,email=excluded.email,data=excluded.data,inviter=excluded.inviter,updated=excluded.updated")
      .bind(h, b.call, b.email.trim().toLowerCase(), JSON.stringify(b.data), b.inviter || null, now(), now()).run();
    return json({ ok: true, handle: h });
  }
  if (p[1] === "invitee" && !p[2]) return json((await env.DB.prepare("SELECT handle,call,email,inviter,updated FROM invitee ORDER BY updated DESC").all()).results);
  if (p[1] === "preview" && p[2]) {
    const inv = await env.DB.prepare("SELECT * FROM invitee WHERE handle=?").bind(p[2]).first();
    if (!inv) return json({ error: "no invitee" }, 404);
    const sample = `https://${inv.handle}.neu.rip/t/PREVIEW`;
    const m = mailData(inv.call, JSON.parse(inv.data), inv.handle, sample, `${ORIGIN}/u/PREVIEW`);
    return url.searchParams.has("json") ? json({ subject: m.subject, text: mailText(m, sample, `${ORIGIN}/u/PREVIEW`) }) : html(render(m, variantTpl(url.searchParams.get("v") || "full")));
  }
  if (p[1] === "send" && p[2] && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    return json(await sendOne(env, p[2].toLowerCase(), { to: b.to, test: !!b.test, variant: ["full", "card", "letter"].includes(b.variant) ? b.variant : "full", subjectOverride: b.subject || null, textOnly: !!b.text_only }));
  }
  if (p[1] === "img" && p[2] && req.method === "PUT") {
    if (!/^[a-z0-9-]+\.(png|jpg|gif)$/.test(p[2])) return json({ error: "name" }, 400);
    await env.IMGS.put("v1/" + p[2], req.body, { httpMetadata: { contentType: p[2].endsWith(".png") ? "image/png" : p[2].endsWith(".gif") ? "image/gif" : "image/jpeg" } });
    return json({ ok: true, url: IMG + p[2] });
  }
  // batches: PUT /admin/mailing/<batch> {title, note, rows[]}; GET /admin/mailing[/<batch>]; PUT /admin/mailing/<batch>/<id> {content|call|state|note};
  // GET /admin/mailing/<batch>/<id>/preview[?json]; POST /admin/mailing/<batch>/send {ids?, limit?, test?, to?}; POST /admin/mailing/<batch>/<id>/manual
  if (p[1] === "mailing") {
    const batch = p[2], id = p[3];
    if (!batch) return json((await env.DB.prepare("SELECT b.*, COUNT(m.invitee_id) n FROM batch b LEFT JOIN mailing m ON m.batch=b.id GROUP BY b.id ORDER BY b.created DESC").all()).results);
    if (!BATCH.test(batch)) return json({ error: "batch name" }, 400);
    if (!id && req.method === "PUT") return json(await putRows(env, batch, await req.json()));
    if (!id && req.method === "GET") { const rows = await batchRows(env, batch); return json({ batch, funnel: funnel(rows), rows }); }
    if (id === "plan" && req.method === "PUT") return json(await putPlan(env, batch, await req.json().catch(() => ({}))));
    // exact send times chosen outside (11-30, the user: "yusen 第一个。我第二个。后面就当地时间越晚的越早排队发"): {rows:[{invitee_id, send_at (ms)}]}
    // one field into content of rows not sent yet: {field: "people", values: {invitee_id: n}} (the people picture's count, 12-01)
    if (id === "set" && req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      if (!["people", "people2"].includes(b.field)) return json({ error: "field" }, 400);
      const st = Object.entries(b.values || {}).filter(([i, v]) => WHO.test(i) && Number.isFinite(Number(v)))
        .map(([i, v]) => env.DB.prepare(`UPDATE mailing SET content=json_set(content,'$.${b.field}',?), updated=? WHERE batch=? AND invitee_id=? AND send_id IS NULL AND content IS NOT NULL`).bind(Number(v), now(), batch, i));
      let n = 0; for (let k = 0; k < st.length; k += 50) for (const r of await env.DB.batch(st.slice(k, k + 50))) n += r.meta.changes || 0;
      return json({ ok: true, given: st.length, set: n });
    }
    // per-person wanted codes from the relay (12-01): {codes: {invitee_id: CODE}} into content.code of rows not sent yet
    if (id === "codes" && req.method === "POST") {
      const b = await req.json().catch(() => ({})), st = Object.entries(b.codes || {}).filter(([i, c]) => WHO.test(i) && /^[A-Z2-9]{6,10}$/.test(String(c)))
        .map(([i, c]) => env.DB.prepare("UPDATE mailing SET content=json_set(content,'$.code',?), updated=? WHERE batch=? AND invitee_id=? AND send_id IS NULL AND content IS NOT NULL").bind(String(c), now(), batch, i));
      let n = 0; for (let k = 0; k < st.length; k += 50) for (const r of await env.DB.batch(st.slice(k, k + 50))) n += r.meta.changes || 0;
      return json({ ok: true, given: st.length, set: n });
    }
    if (id === "send-at" && req.method === "POST") {
      const b = await req.json().catch(() => ({})), st = (Array.isArray(b.rows) ? b.rows : []).filter((r) => WHO.test(String(r.invitee_id || "")) && Number(r.send_at) > 0)
        .map((r) => env.DB.prepare("UPDATE mailing SET send_at=?, updated=? WHERE batch=? AND invitee_id=? AND send_id IS NULL").bind(Number(r.send_at), now(), batch, r.invitee_id));
      for (let i = 0; i < st.length; i += 50) await env.DB.batch(st.slice(i, i + 50));
      return json({ ok: true, set: st.length });
    }
    if (id === "schedule" && req.method === "POST") return json(await schedule(env, batch, await req.json().catch(() => ({}))));
    if (id === "hold" && req.method === "POST") { const b = await req.json().catch(() => ({})); await env.DB.prepare("INSERT INTO meta (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind("hold:" + batch, b.on === false ? "0" : "1").run(); return json({ ok: true, batch, hold: b.on !== false }); }
    if (id === "send" && req.method === "POST") { const b = await req.json().catch(() => ({})); return json(await sendRows(env, batch, { ids: Array.isArray(b.ids) ? b.ids.filter((x) => WHO.test(x)) : null, limit: b.limit, test: !!b.test, to: b.to, variant: ["full", "scene", "card", "letter"].includes(b.variant) ? b.variant : null, textOnly: !!b.text_only, sender: SENDERS[b.sender] ? b.sender : null })); }
    if (!WHO.test(id || "")) return json({ error: "id" }, 400);
    if (p[4] === "preview") {
      const r = await env.DB.prepare("SELECT * FROM mailing WHERE batch=? AND invitee_id=?").bind(batch, id).first();
      if (!r?.content) return json({ error: "no content" }, 404);
      const sample = `${ORIGIN}/Xk7mP2qa`, d = JSON.parse(r.content);
      const m = mailData(r.call, d, id, sample, `${ORIGIN}/u/PREVIEW`);
      const v = url.searchParams.get("v") || (await bestVariant(env, d.img || id, d.anim));
      return url.searchParams.has("json") ? json({ from: senderOf(r.sender).from, subject: m.subject, variant: v, text: mailText(m, sample, `${ORIGIN}/u/PREVIEW`) }) : html(render(m, variantTpl(v)));
    }
    if (p[4] === "manual" && req.method === "POST") return json(await manualRow(env, batch, id));
    if (p[4] === "gmail" && req.method === "POST") return json(await gmailRow(env, batch, id));
    if (req.method === "PUT") return json(await putContent(env, batch, id, await req.json()));
    return json({ error: "not found" }, 404);
  }
  // is INVITE_KEY the same as the neu.rip site's? the signature of a fixed word that is no one's identity (never a usable token)
  if (p[1] === "key-check" && req.method === "GET") return json({ sig: b64u((await hmac(enc.encode(env.INVITE_KEY), "nr-invite-v1:keycheck")).subarray(0, 12)) });
  if (p[1] === "sync-opens" && req.method === "POST") return json(await syncOpens(env));
  // GET /admin/archive = counts; POST /admin/archive/sync {days?} = Resend API + behaviour now; POST /admin/archive/migrate = once, from send/event
  if (p[1] === "archive" && !p[2] && req.method === "GET") return json(await archiveStats(env));
  if (p[1] === "archive" && p[2] === "sync" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    return json({ api: await archiveApi(env, { days: b.days || 7, maxPages: b.pages || 20 }), behavior: await archiveBehavior(env) });
  }
  if (p[1] === "archive" && p[2] === "migrate" && req.method === "POST") return json(await archiveMigrate(env));
  if (p[1] === "sends") return json((await env.DB.prepare("SELECT id,handle,email,test,token_id,token_hash,status,error,sent_at,last_event_at,batch,invitee_id,channel,mail_open_at,link_open_at,chat_at,confirm_at FROM send ORDER BY sent_at DESC LIMIT 500").all()).results);
  // per send: was the link opened, chatted, confirmed (the neu.rip site's invite_opens, joined on token_hash; 11-23)
  if (p[1] === "opens") {
    const since = url.searchParams.get("since") || new Date(now() - 30 * 86400e3).toISOString().slice(0, 10);
    const r = await fetch("https://www.neu.rip/admin/invite-opens?since=" + encodeURIComponent(since), { headers: { "x-ops-key": env.NEURIP_OPS_KEY || "", "user-agent": "neurip-mail/1" } });
    if (!r.ok) return json({ error: "neu.rip invite-opens answered " + r.status + (r.status === 404 ? " (its OPS_KEY secret may not be set yet)" : "") }, 502);
    const body = await r.json(), rows = Array.isArray(body) ? body : body.rows || [];
    const byTok = new Map(rows.map((o) => [o.tok, o]));
    // ?raw=1: the site's rows as they are, each marked with the send it joins (if any), to check the join (12-01)
    if (url.searchParams.get("raw")) { const all = new Map((await env.DB.prepare("SELECT token_hash, batch, test, invitee_id FROM send WHERE token_hash IS NOT NULL").all()).results.map((x) => [x.token_hash, x])); return json(rows.map((o) => ({ ...o, send: all.get(o.tok) || null }))); }
    const sends = (await env.DB.prepare("SELECT id,handle,email,test,token_hash,status,sent_at FROM send WHERE sent_at>? ORDER BY sent_at DESC").bind(Date.parse(since) || 0).all()).results;
    const out = sends.map((s) => { const o = byTok.get(s.token_hash) || {}; return { ...s, opens: o.opens || 0, scans: o.scans || 0, first_open: o.first_open || null, kind: o.kind || null, first_chat: o.first_chat || null, confirmed: o.confirmed || null }; });
    const real = out.filter((x) => !x.test);
    return json({ sent: real.length, opened: real.filter((x) => x.opens).length, chatted: real.filter((x) => x.first_chat).length, confirmed: real.filter((x) => x.confirmed).length, sends: out });
  }
  // the bounce guard by hand: GET state, POST {ack:"stop"|"go"} (stop keeps Resend paused, go lets it continue), {clear:true} resets it
  if (p[1] === "guard") {
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      if (b.alert_test) { const w = await env.DB.prepare("SELECT COUNT(*) n, SUM(status='bounced') b, SUM(status='complained') c FROM send WHERE test=0 AND channel='resend' AND sent_at>?").bind(now() - 7 * 86400e3).first(); await alertGuard(env, w, `TEST ALERT: last 7 days ${w.n} sent, ${w.b} bounced, ${w.c} complaints`); }
      if (b.clear) { await env.DB.prepare("DELETE FROM meta WHERE k IN ('guard:since','guard:ack')").run(); }
      else if (b.ack === "stop" || b.ack === "go") await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('guard:ack',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(b.ack === "stop" ? "stop" : "").run();
    }
    const m = (await env.DB.prepare("SELECT k,v FROM meta WHERE k LIKE 'guard:%'").all()).results;
    return json({ meta: m, limits: { MAX_BOUNCE, MAX_COMPLAINT, MIN_FOR_RATES }, guard: await guard(env, false) });
  }
  // a bounce notice found in the user's Gmail (gmail-send.py reads mailer-daemon mail every ten minutes): that Gmail send is a bounce,
  // the address is not mailed again; {email, reason}
  if (p[1] === "gmail-bounce" && req.method === "POST") {
    const b = await req.json().catch(() => ({})), em = String(b.email || "").trim().toLowerCase();
    if (!okEmail(em)) return json({ error: "email" }, 400);
    const r = await env.DB.prepare("UPDATE send SET status='bounced', delivered_at=NULL, error=? WHERE channel='gmail' AND test=0 AND lower(email)=? AND status IN ('sent','delivered')").bind("gmail bounce: " + String(b.reason || "").slice(0, 200), em).run();
    if (r.meta.changes) await env.DB.prepare("INSERT OR IGNORE INTO suppress (email,reason,at) VALUES (?,?,?)").bind(em, "bounce", now()).run();
    return json({ ok: true, marked: r.meta.changes });
  }
  if (p[1] === "gmail-due") return json(await gmailDue(env, Number(url.searchParams.get("limit")) || 5));
  if (p[1] === "gmail-result" && p[2] && req.method === "POST") return json(await gmailResult(env, p[2], await req.json().catch(() => ({}))));
  if (p[1] === "replies") return json((await env.DB.prepare("SELECT at,detail FROM event WHERE type='email.received' ORDER BY at DESC LIMIT 200").all()).results);
  if (p[1] === "suppress" && req.method === "PUT" && p[2]) {
    await env.DB.prepare("INSERT OR REPLACE INTO suppress (email,reason,at) VALUES (?,?,?)").bind(decodeURIComponent(p[2]).toLowerCase(), "manual", now()).run();
    return json({ ok: true });
  }
  if (p[1] === "suppress") return json((await env.DB.prepare("SELECT * FROM suppress ORDER BY at DESC").all()).results);
  if (p[1] === "stats") {
    const rows = (await env.DB.prepare(`SELECT date(sent_at/1000,'unixepoch') day, COUNT(*) sent, SUM(status='delivered') delivered, SUM(status='delayed') delayed,
      SUM(status='bounced') bounced, SUM(status='complained') complained, SUM(status='failed') failed, SUM(mail_open_at IS NOT NULL) mail_opened, SUM(link_open_at IS NOT NULL) link_opened,
      SUM(confirm_at IS NOT NULL) confirmed FROM send WHERE test=0 GROUP BY day ORDER BY day DESC LIMIT 30`).all()).results;
    return json({ paused: await guard(env, false), days: rows });
  }
  return json({ error: "not found" }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/webhook/resend" && req.method === "POST") return webhook(req, env);
    const gs = url.pathname.match(/^\/g\/(stop|go)\/(\d+)\.([A-Za-z0-9_-]+)$/);
    if (gs) {
      if (gs[3] !== (await guardToken(env, gs[2], gs[1])) && gs[3] !== (await guardToken(env, gs[2], "stop"))) return new Response("not found", { status: 404 });
      if (req.method === "POST" || url.searchParams.get("do") === "1") { await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('guard:ack',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(gs[1] === "stop" ? "stop" : "").run(); return page(`<p>${gs[1] === "stop" ? "Sending stopped. Lift it with the hold or /admin/guard." : "Sending continues."}</p>`); }
      return page(`<p>Stop Resend sending until you lift it?</p><form method="post"><button>Stop sending</button></form>`);
    }
    if (url.pathname.startsWith("/u/")) return unsub(req, env, url.pathname.slice(3));
    const op = url.pathname.match(/^\/o\/([0-9a-f-]{36})\/([a-z0-9-]+\.(?:gif|png))$/);
    if (op && (req.method === "GET" || req.method === "HEAD")) return openPicture(req, env, ctx, op[1], op[2]);
    const sc = url.pathname.match(/^\/([A-Za-z0-9]{8})$/);
    if (sc && (req.method === "GET" || req.method === "HEAD")) return openShort(req, env, ctx, sc[1]);
    if (url.pathname === "/ops" || url.pathname.startsWith("/ops/")) return ops(req, env, url);
    if (url.pathname.startsWith("/admin/")) return authed(req, env) ? admin(req, env, url) : json({ error: "unauthorized" }, 401);
    return new Response("neu.rip mail", { status: 200 });
  },
  async scheduled(ev, env, ctx) {
    // every minute: due invitations only, a few per run (one run reaches ~17 sends before its subrequest budget, 11-30);
    // every tenth minute also the opens / archive pulls
    ctx.waitUntil(env.DB.prepare("UPDATE send SET delivered_at=sent_at+1800000 WHERE channel='gmail' AND test=0 AND status='sent' AND delivered_at IS NULL AND sent_at<?").bind(now() - 1800000).run().catch((e) => console.log("gmail delivered", String(e))));
    if (new Date(ev.scheduledTime).getUTCMinutes() % 10 !== 0) {
      ctx.waitUntil(sendDue(env, 12).then((r) => Object.keys(r).length && console.log("send due", JSON.stringify(r).slice(0, 300))).catch((e) => console.log("send due", String(e))));
      return;
    }
    ctx.waitUntil((async () => {
      await syncOpens(env).catch((e) => console.log("sync opens", String(e)));
      await archiveBehavior(env).catch((e) => console.log("archive behavior", String(e)));
      await archiveApi(env).catch((e) => console.log("archive api", String(e)));
      await sendDue(env).then((r) => Object.keys(r).length && console.log("send due", JSON.stringify(r).slice(0, 500))).catch((e) => console.log("send due", String(e)));
    })());
  },
};
