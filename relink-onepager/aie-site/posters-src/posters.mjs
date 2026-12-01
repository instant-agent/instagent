// two opening posters (1080x1920, open full screen in a chat): the network (how you join, how people meet) and the
// agenda (the talks, the speakers' work, talking to them). Run from this folder: `node posters.mjs` writes
// posters_zh.html / posters_en.html; each is shot at 1080x3840 in headless Chrome and cut into two 1080x1920 PNGs,
// which go to ../site/posters/<lang>/{1-network,2-agenda}.png
import fs from "node:fs";
const SITE = new URL("../site/", import.meta.url);
// the octopus is white lines on the red square everywhere (11-01, the user: black lines were hard to see too often)
// at poster size the icon's hairline (1.4) reads as pink haze, so the lines are drawn thicker here
const AV = `data:image/svg+xml;base64,${Buffer.from(fs.readFileSync(new URL("icons/a-network-lines.svg", SITE), "utf8").replace('stroke-width="1.4"', 'stroke-width="3.4"').replace(/#E5342A/gi, "#F8E18E").replace(/#FFFFFF/g, "#060606")).toString("base64")}`;
const AIE = `data:image/svg+xml;base64,${fs.readFileSync(new URL("tool-forms/aie-icon.svg", SITE)).toString("base64")}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>");
// numbers in a headline go red, and so does *anything marked*
const hot = (s) => esc(s).replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/(~?\d[\d,.:]*\+?)(?![^<]*<\/em>)/g, "<em class=\"n\">$1</em>");

// thin line icons, 48px, stroke = currentColor
const I = {
  link: `<path d="M20 28l8-8M17 23l-4 4a6 6 0 008 8l4-4M31 25l4-4a6 6 0 00-8-8l-4 4"/>`,
  fwd: `<path d="M26 14l10 10-10 10M36 24H20a8 8 0 00-8 8v4"/>`,
  say: `<path d="M10 14h28v18H22l-8 6v-6h-4z"/>`,
  check: `<rect x="11" y="9" width="26" height="30" rx="3"/><path d="M17 24l5 5 9-10"/>`,
  ask: `<circle cx="21" cy="21" r="10"/><path d="M28 28l10 10"/>`,
  found: `<circle cx="14" cy="18" r="5"/><circle cx="34" cy="18" r="5"/><circle cx="24" cy="34" r="5"/><path d="M18 21l4 9M30 21l-4 9M19 18h10" stroke-dasharray="2 3"/>`,
  knock: `<path d="M12 38V12h24v26M12 38h24"/><circle cx="30" cy="26" r="1.6" fill="currentColor"/>`,
  bot: `<path d="M10 14l8 8-8 8M22 32h16"/>`,
  im: `<rect x="8" y="12" width="18" height="14" rx="3"/><rect x="22" y="22" width="18" height="14" rx="3"/>`,
  wechat: `<path d="M19 11c-7 0-12 4.3-12 9.6 0 3 1.6 5.6 4.2 7.3L10 32l4.6-2.4c1.4.4 2.9.6 4.4.6"/><path d="M29 18c6.1 0 11 3.9 11 8.7 0 2.6-1.4 4.9-3.7 6.5L37 37l-4.1-2.2c-1.2.3-2.5.5-3.9.5-6.1 0-11-3.9-11-8.6S22.9 18 29 18z"/><circle cx="15" cy="18" r="1.2" fill="currentColor"/><circle cx="23" cy="18" r="1.2" fill="currentColor"/>`,
  feishu: `<path d="M9 20l13 8 17-17-9 25-8-8"/><path d="M22 28l-3 9 3-1"/>`,
  imessage: `<path d="M24 10c-9.4 0-17 6-17 13.5 0 4.2 2.4 8 6.2 10.4L12 39l6.2-3c1.8.5 3.8.8 5.8.8 9.4 0 17-6 17-13.3S33.4 10 24 10z"/>`,
  whatsapp: `<path d="M24 8a16 16 0 0 0-13.8 24.1L8 40l8.1-2.1A16 16 0 1 0 24 8z"/><path d="M18 17c-.6 1.6-.4 4 2 6.8s5.6 4.6 7.5 4.6c1.5 0 2.6-.9 2.8-2.2l-3.2-1.6-1.6 1.6c-2-.8-3.7-2.5-4.6-4.5l1.5-1.6L21 16.7c-1.4-.2-2.6.4-3 .3z"/>`,
  web: `<circle cx="24" cy="24" r="15"/><path d="M9 24h30M24 9c4.5 4.4 6.5 9.4 6.5 15S28.5 34.6 24 39c-4.5-4.4-6.5-9.4-6.5-15S19.5 13.4 24 9z"/>`,
  dingtalk: `<path d="M12 12c8 2 18 3.5 26 3l-7 9h6L22 38l3-9h-8l3-5c-4-1-6.5-4.5-8-12z"/>`,
  mail: `<rect x="7" y="12" width="34" height="24" rx="3"/><path d="M8 14l16 12 16-12"/>`,
  chatgpt: `<g transform="translate(24 24)">${[0, 60, 120, 180, 240, 300].map((r) => `<path transform="rotate(${r})" d="M-5 -6.5a8.5 8.5 0 0 1 13 -7.5l0 11"/>`).join("")}</g>`,
  claude: `<g transform="translate(24 24)">${[0, 30, 60, 90, 120, 150].map((r) => `<path transform="rotate(${r})" d="M0 -15V15"/>`).join("")}</g>`,
  a_claude: `<g transform="translate(24 24)">${[0, 30, 60, 90, 120, 150].map((r, i) => `<path transform="rotate(${r + (i % 2) * 7})" d="M0 ${i % 2 ? -12 : -15}V${i % 2 ? 13 : 15}"/>`).join("")}</g>`,
  a_chatgpt: `<g transform="translate(24 24)">${[0, 60, 120, 180, 240, 300].map((r) => `<path transform="rotate(${r})" d="M-5 -6.5a8.5 8.5 0 0 1 13 -7.5l0 11"/>`).join("")}</g>`,
  a_qwen: `<path d="M24 7l14.7 8.5v17L24 41 9.3 32.5v-17z"/><path d="M18 19l6-3.5 6 3.5v7l-6 3.5M24 29.5l6 3.5"/>`,
  a_doubao: `<circle cx="24" cy="25" r="9"/><path d="M13 30c-2-9 1.5-19 11-19s13 10 11 19"/><path d="M15 21c4 0 8-2 10-5 1.5 3 5 5 8.5 5"/><circle cx="21" cy="26" r=".9" fill="currentColor"/><circle cx="27" cy="26" r=".9" fill="currentColor"/>`,
  a_workbuddy: `<circle cx="24" cy="24" r="15"/><path d="M9.5 21c5 2.5 24 2.5 29 0"/><path d="M18 31v4M30 31v4"/><circle cx="19" cy="16" r="1" fill="currentColor"/><circle cx="29" cy="16" r="1" fill="currentColor"/>`,
  a_openclaw: `<ellipse cx="24" cy="26" rx="11" ry="10"/><path d="M19 16.5l-3-5M29 16.5l3-5M13 27H9M35 27h4M20 36l-1 4M28 36l1 4"/><circle cx="20" cy="23" r="1.4" fill="currentColor"/><circle cx="28" cy="23" r="1.4" fill="currentColor"/>`,
  a_opencode: `<rect x="10" y="8" width="28" height="32" rx="1.5"/><rect x="17" y="15" width="14" height="18"/><path d="M17 24h14"/>`,
  a_hermes: `<circle cx="24" cy="24" r="9"/><path d="M15 23c3-1 6-4 7-8 2 4 6 7 11 8"/><path d="M15 24c-1.5 6-1 12-4 15M33 24c1.5 6 1 12 4 15"/><path d="M14 18c1-5 5-8 10-8s9 3 10 8"/>`,
  a_muse: `<path d="M9 31c3-6 5-12 7-12s-2 9 0 9 5-10 8-10-1 9 1 9 5-9 8-9-1 8 1 9c1.5.6 3-1 5-3"/>`,
  apps: `<rect x="9" y="9" width="12" height="12" rx="3"/><rect x="27" y="9" width="12" height="12" rx="3"/><rect x="9" y="27" width="12" height="12" rx="3"/><rect x="27" y="27" width="12" height="12" rx="3"/>`,
  agent: `<rect x="7" y="11" width="34" height="26" rx="3"/><path d="M14 20l5 4-5 4M23 29h9"/>`,
  fork: `<circle cx="15" cy="11" r="3.5"/><circle cx="33" cy="11" r="3.5"/><circle cx="24" cy="37" r="3.5"/><path d="M15 14.5v3c0 3 2 5 5 5h8c3 0 5-2 5-5v-3M24 22.5v11"/>`,
  mode: `<rect x="7" y="16" width="34" height="16" rx="8"/><circle cx="31" cy="24" r="5"/>`,
  target: `<circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="9"/><circle cx="24" cy="24" r="3"/>`,
  pick: `<path d="M24 9l4.5 9.2 10.1 1.5-7.3 7.1 1.7 10-9-4.7-9 4.7 1.7-10-7.3-7.1 10.1-1.5z"/>`,
  repo: `<path d="M14 10h20v28l-10-6-10 6z"/><path d="M19 17h10M19 22h6"/>`,
  crowd: `<circle cx="16" cy="18" r="5"/><circle cx="32" cy="18" r="5"/><path d="M7 37c0-5 4-9 9-9s9 4 9 9M23 37c0-5 4-9 9-9s9 4 9 9"/>`,
};
// the small marks in a row are scaled to one box (11-02, the user: they did not line up): each mark's drawn extent
// (measured with getBBox) is centred and fitted to 32 units, the stroke kept at one width
const BB = { wechat: [7, 11, 33, 26], feishu: [9, 11, 30, 26], dingtalk: [12, 12, 26, 26], imessage: [7, 10, 34, 29], whatsapp: [8, 8, 32, 32], web: [9, 9, 30, 30], mail: [7, 12, 34, 24],
  a_claude: [11, 9, 26, 30], a_chatgpt: [6.8, 8.7, 34.5, 30.6], a_qwen: [9.3, 7, 29.4, 34], a_doubao: [12.5, 11, 23.1, 23], a_workbuddy: [9, 9, 30, 30], a_openclaw: [9, 11.5, 30, 28.5], a_opencode: [10, 8, 28, 32], a_hermes: [11, 10, 26, 29], a_muse: [9, 18, 30, 13] };
const icoFit = (k) => { const [x, y, w, h] = BB[k], f = 32 / Math.max(w, h * (k === "a_muse" ? 1.6 : 1)); return `<svg class="ic" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(24 24) scale(${f.toFixed(3)}) translate(${-(x + w / 2)} ${-(y + h / 2)})">${I[k]}</g></svg>`; };
const ico = (k) => `<svg class="ic" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;

const T = {
  zh: {
    foot: "11.05–06 · 上海虹桥希尔顿",
    net: {
      title: "如何找到*同频伙伴*？",
      join: "你的上下文",
      steps: [["link", "Drop links", "主页、GitHub、小红书、即刻、知乎、抖音、Bonjour"], ["fwd", "Forward / Screenshot / Upload", "飞书文档、公众号文章、幻灯片、简历"], ["say", "intent · interest · taste", "直接在 IM 里说，没有选项、没有标签"]],
      meet: "破冰",
      modes: [["ask", "Query", "「谁在搞 agent 沙箱？」　「中午有人一起吃三明治吗？」"], ["knock", "Knock", "Agent 带着足够的上下文先去敲门，由你来决定"], ["mode", "Mode", "主动或静待；有人找你时马上知道，或定时发送摘要"]],
      alt: "Wherever you chat",
      own: "BYO agent",
      agents: [["claude", "Claude"], ["chatgpt", "ChatGPT"], ["qwenwork", "千问办公"], ["doubao", "豆包工作"], ["workbuddy", "WorkBuddy"], ["openclaw", "OpenClaw"], ["opencode", "OpenCode"], ["hermes", "Hermes"], ["muse", "Muse"]],
      chs: [["wechat", "微信"], ["feishu", "飞书"], ["dingtalk", "钉钉"], ["imessage", "iMessage"], ["whatsapp", "WhatsApp"], ["web", "网页"]],
    },
    agenda: {
      title: "如何上手*硬核大会*？",
      stats: [["52", "场分享"], ["59", "位讲者与主持"], ["200+", "开源项目"]],
      rows: [["target", "Target", "说你在解决的问题，找到该听的场次和时间"], ["fork", "Fork", "讲者在做的项目、公开 repo 和论文"], ["say", "Issue", "给演讲开个 issue：提问和反馈直达讲者"], ["crowd", "Mutuals", "与关注同一话题的人，建立相互联系"]],
      qs: ["我在做 agent 沙箱，哪几场该听？", "Xuanwo 在 LanceDB 做的项目，repo 在哪？", "给 Ivan Burazin 的演讲留个问题", "茶歇有人一起喝杯咖啡吗？", "一起去试试酒店里的米其林新荣记么？"],
    },
  },
  en: {
    foot: "Nov 5–6 · Hilton Shanghai Hongqiao",
    net: {
      title: "1,000+ AI builders\n1-second icebreakers",
      join: "Your context",
      steps: [["link", "Drop links", "homepage, GitHub, LinkedIn, X, Instagram, TikTok"], ["fwd", "Forward / Screenshot / Upload", "Notion pages, Substack posts, slides, a CV"], ["say", "intent · interest · taste", "just say it in chat: no forms, no tags"]],
      meet: "Meet",
      modes: [["ask", "Query", "\"Who's on agent sandboxes?\"   \"Sandwiches at lunch, anyone?\""], ["knock", "Knock", "your agent knocks first, with enough context; you decide"], ["mode", "Mode", "active or quiet; hear about it now, or in a digest"]],
      alt: "Wherever you chat",
      own: "BYO agent",
      agents: [["claude", "Claude"], ["chatgpt", "ChatGPT"], ["qwenwork", "QwenWork"], ["doubao", "Doubao Work"], ["workbuddy", "WorkBuddy"], ["openclaw", "OpenClaw"], ["opencode", "OpenCode"], ["hermes", "Hermes"], ["muse", "Muse"]],
      chs: [["whatsapp", "WhatsApp"], ["imessage", "iMessage"], ["web", "Web"], ["wechat", "WeChat"], ["feishu", "Feishu"], ["dingtalk", "DingTalk"]],
    },
    agenda: {
      title: "More *hands-in/up* at the\nmost *hands-on* conference",
      stats: [["52", "sessions"], ["59", "speakers & hosts"], ["200+", "OSS projects"]],
      rows: [["target", "Target", "say what you're solving; get the sessions and times that fit"], ["fork", "Fork", "what each speaker builds: repos, papers, posts"], ["say", "Issue", "open an issue on the talk: questions and feedback go to the speaker"], ["crowd", "Mutuals", "connect both ways with people on the same topic"]],
      qs: ["I build agent sandboxes. Which talks?", "Where's the repo for Xuanwo's LanceDB work?", "Leave a question for Ivan Burazin's talk", "Anyone up for coffee at the break?", "Michelin-starred Xin Rong Ji, anyone?"],
    },
  },
};

// whose poster it is: 1 both (the event and the network), 2 the event's agenda.
// The network's name is its lockup (11-01): icon + "a network@aie.sh", lowercase, Quicksand 500.
const MARK = `<span class="lock"><img src="${AV}"><span class="mark">a network</span></span>`;
const AIEMARK = `<span class="lock"><img src="${AIE}"><span>AIE Shanghai</span></span>`;
// both posters carry the same pair of marks, no page numbers (11-01)
const PAIR = `<span class="pair"><img class="p1" src="${AIE}"><img class="p2" src="${AV}"></span>`;
// the pair sits top right with the line under it (11-02, the user)
const head = () => `<header>${PAIR}<small class="motto"><span>great solo, mighty together</span></small></header>`;
// the way in sits at the bottom of every poster (11-02, the user)
// the QR for https://aie.and.bot sits right above the address (11-02, the user), made with python's qrcode (border 0, level M)
const QR = fs.readFileSync(new URL("qr-aie.svg", import.meta.url), "utf8").replace(/<\?xml[^>]*>/, "");
const foot = (c) => `<div class="qr">${QR}</div><footer><span>${esc(c.foot)}</span><b>aie.and.bot</b></footer>`;

const AG = { claude: "a_claude", chatgpt: "a_chatgpt", qwenwork: "a_qwen", doubao: "a_doubao", workbuddy: "a_workbuddy", openclaw: "a_openclaw", opencode: "a_opencode", hermes: "a_hermes", muse: "a_muse" };
const row = ([k, a, b]) => `<div class="mode">${ico(k)}<div><b>${esc(a)}</b><span>${esc(b)}</span></div></div>`;
function net(c) {
  const p = c.net;
  return `<section>${head()}<h1 class="top">${hot(p.title)}</h1>
<div class="modes six"><div class="grp">${[["apps", p.alt, p.chs.map(([k, a]) => [k, a])], ["agent", p.own, p.agents.map(([k, a]) => [AG[k], a])]].map(([k, a, list]) => `<div class="mode">${ico(k)}<div><b>${esc(a)}</b><div class="marks">${list.map(([m, n]) => `<i>${icoFit(m)}${esc(n)}</i>`).join("")}</div></div></div>`).join("")}</div><div class="grp">${p.steps.map(row).join("")}</div><div class="grp">${p.modes.map(row).join("")}</div></div>
${foot(c)}</section>`;
}
function agenda(c) {
  const p = c.agenda;
  return `<section>${head()}<h1 class="top">${hot(p.title)}</h1>
<div class="stats">${p.stats.map(([n, l]) => `<div><b>${n}</b><span>${esc(l)}</span></div>`).join("")}</div>
<div class="rows">${p.rows.map(([k, a, b]) => `<div class="mode">${ico(k)}<div><b>${esc(a)}</b><span>${esc(b)}</span></div></div>`).join("")}</div>
<div class="qs">${p.qs.map((q) => `<div class="q"><s>&gt;</s>${esc(q)}</div>`).join("")}</div>
${foot(c)}</section>`;
}

// the type of ai.engineer/shanghai (11-02, the user): Instrument Sans for the text, Instrument Serif italic (their art
// "Shanghai") for the numbers; Chinese in Alibaba PuHuiTi for titles and Noto Sans SC, the site's own, for the rest
const MONO = `"Instrument Sans","Noto Sans SC",sans-serif`;
const SANS = `"Instrument Sans","Noto Sans SC",sans-serif`, ART = `"Instrument Serif",serif`, ZHT = `"Alibaba PuHuiTi 3.0","Noto Sans SC",sans-serif`;
const FONTS = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Instrument+Sans:wght@400..700&family=Instrument+Serif:ital@0;1&family=Noto+Sans+SC:wght@400;500;700&display=block">`;
const TYPE = `.mode b{font-family:${ART};font-weight:400;font-size:40px;letter-spacing:-.3px;line-height:1.1}.mode span{font-size:25px;color:rgba(255,255,255,.7)}.stats span{text-transform:uppercase;letter-spacing:3px;font-size:21px;color:rgba(255,255,255,.96);margin-top:16px}footer{text-transform:uppercase;letter-spacing:2.5px;font-size:19px}footer b{text-transform:none;letter-spacing:.5px;font-size:21px}.q{border-radius:999px;padding:16px 30px}h1{font-family:${ART};font-weight:400;letter-spacing:-1.5px}h1 em{font-style:italic}.og h1{font-family:${ART};font-weight:400}.zh h1 em{font-style:normal}.zh .og h1,.zh h1{font-family:${ZHT};font-weight:900;letter-spacing:0}.pair .p1{box-shadow:0 0 0 2px rgba(255,255,255,.35)}.stats b{color:#F8E18E}h1 em.n{font-family:${ART};font-style:italic;font-weight:400;letter-spacing:-1px}.zh h1{font-family:${ZHT};font-weight:900;letter-spacing:0}`;
const CSS = `*{box-sizing:border-box}html,body{margin:0;background:#060606}
body{font-family:${SANS};color:rgba(255,255,255,.96)}
section{width:1080px;height:1920px;position:relative;overflow:hidden;background:#060606;padding:72px 84px 0}
header{position:absolute;top:72px;right:84px;display:flex;flex-direction:column;align-items:flex-end;gap:14px;font-size:28px;font-weight:500;letter-spacing:.2px}
@font-face{font-family:"PuHuiTi Thin";src:local("AlibabaPuHuiTi-3-35-Thin"),local("Alibaba PuHuiTi 3.0 35 Thin"),url("${new URL("AlibabaPuHuiTi-3-35-Thin.otf", `file://${process.env.HOME}/Library/Fonts/`)}")}
header .motto{display:flex;flex-direction:column;align-items:center;width:118px;font-family:"Geist",sans-serif;font-weight:100;font-size:18px;line-height:1.25;color:#fff;white-space:nowrap}
@font-face{font-family:"a network mark";src:url(data:font/woff2;base64,${fs.readFileSync(new URL("fonts/quicksand-mark.woff2", SITE)).toString("base64")}) format("woff2");font-weight:500}
.lock{display:inline-flex;align-items:center;gap:16px}.lock img{width:52px;height:52px;border-radius:13px}
.mark{font-family:"a network mark",ui-rounded,sans-serif;font-weight:500;font-size:31px;letter-spacing:.1px}
header .x{font-style:normal;color:rgba(255,255,255,.45);font-weight:300;margin:0 4px}header b{margin-left:auto;font-weight:400;color:rgba(255,255,255,.45);font-size:26px;font-family:${MONO}}
.kick{margin-top:90px;font-size:27px;color:#F8E18E;font-weight:500;font-family:${MONO};letter-spacing:.5px}
h1{margin:18px 0 0;font-size:104px;line-height:1.1;font-weight:800;letter-spacing:-2px;white-space:nowrap}
h1.top{margin-top:184px}h1 em{font-style:normal;color:#F8E18E}
.ic{width:56px;height:56px;flex:none;color:rgba(255,255,255,.96)}
.sub{margin-top:52px;padding-bottom:6px;font-size:26px;color:rgba(255,255,255,.45);font-family:${MONO}}
.grid{display:grid;grid-template-columns:1fr 1fr;border-bottom:1.5px dashed rgba(248,225,142,.18)}
.cell{display:flex;gap:20px;align-items:flex-start;padding:24px 0}.cell:nth-child(odd){padding-right:20px;border-right:1.5px dashed rgba(248,225,142,.18)}.cell:nth-child(even){padding-left:24px}
.cell:nth-child(-n+2){border-bottom:1.5px dashed rgba(248,225,142,.18)}.cell.hl .ic{color:#F8E18E}
.cell b{display:block;font-size:32px;font-weight:650}.cell span{display:block;font-size:25px;line-height:1.45;color:rgba(255,255,255,.66);margin-top:4px}
.mode{display:flex;gap:28px;padding:24px 0;border-bottom:1.5px dashed rgba(248,225,142,.18)}.mode .ic{margin-top:4px}
.mode.hl .ic{color:#F8E18E}.mode b{display:block;font-family:${MONO};font-size:31px;font-weight:600}.mode span{display:block;font-size:26px;line-height:1.5;color:rgba(255,255,255,.66);margin-top:6px}
.open{margin-top:48px;background:#F8E18E;color:#fff;border-radius:22px;padding:30px 36px 32px;display:flex;align-items:flex-end;justify-content:space-between}
.open .ol{display:block;font-size:27px;font-weight:500;opacity:.85}.open b{display:block;margin-top:6px;font-size:66px;line-height:1.05;font-weight:800;letter-spacing:-1px}.open .tz{font-size:26px;opacity:.85;padding-bottom:10px}
.alt{margin:26px 0 0;font-size:25px;line-height:1.5;color:rgba(255,255,255,.66)}
.stats{display:flex;margin-top:56px;border-top:1.5px solid rgba(248,225,142,.4);border-bottom:1.5px dashed rgba(248,225,142,.18)}
.stats div{flex:1;padding:28px 0}.stats div+div{padding-left:34px;border-left:1.5px dashed rgba(248,225,142,.18)}
.stats b{display:block;font-size:120px;font-weight:400;line-height:1;letter-spacing:-2px;font-family:${ART};font-style:italic}.stats span{display:block;margin-top:12px;font-size:26px;color:rgba(255,255,255,.66);font-family:${MONO}}
.rows{margin-top:44px;border-top:1.5px solid rgba(248,225,142,.4)}.rows .mode{padding:26px 0}.rows .mode span{white-space:pre}.rows{border-top:0}
.qs{margin-top:32px;display:flex;flex-direction:column;gap:12px}.qs .q{padding:18px 28px;font-size:30px}
/* Geist sits taller than Instrument Sans: the English asks keep clear of the footer (11-02) */
.en .qs{margin-top:24px;gap:10px}.en .qs .q{padding:16px 28px}
.q{font-family:"Geist","Noto Sans SC",sans-serif;align-self:flex-start;background:#151515;color:rgba(255,255,255,.92);border:1px solid rgba(248,225,142,.2);border-radius:18px;padding:22px 30px;font-size:31px;line-height:1.4;max-width:912px}
.q s{text-decoration:none;color:#F8E18E;font-family:${MONO};margin-right:16px}
.note{position:absolute;left:84px;right:84px;bottom:150px;font-size:23px;color:rgba(255,255,255,.45);line-height:1.5}
footer{position:absolute;left:84px;right:84px;bottom:72px;font-size:24px;color:rgba(255,255,255,.45);font-family:${MONO};display:flex;justify-content:space-between;align-items:baseline}footer b{font-weight:400;width:150px;text-align:center;white-space:nowrap}.qr{position:absolute;right:84px;bottom:116px;width:150px;height:150px;padding:12px;background:#fff;border-radius:14px;box-shadow:0 0 0 1px rgba(248,225,142,.16)}.qr svg{display:block;width:100%;height:100%}.pair{display:inline-flex;align-items:center}.pair img{width:64px;height:64px;border-radius:16px;box-shadow:0 0 0 4px #060606}.pair .p1{position:relative;z-index:2}.pair .p2{margin-left:-10px;z-index:1}
.en h1{font-size:96px}
.mode{padding:20px 0}.sub{margin-top:40px}
.alts{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:24px}
.alt{display:grid;grid-template-columns:auto 1fr;column-gap:14px;align-items:center;border:1.5px solid rgba(248,225,142,.3);border-radius:22px;padding:22px 26px 24px;background:#0e0e0e}.alt .ic{width:44px;height:44px}.alt span{grid-column:1/-1}.alt b{display:block;font-size:32px;font-weight:650}.alt span{display:block;font-size:24px;line-height:1.5;color:rgba(255,255,255,.66);margin-top:6px}
.sub.own{margin-top:30px}.ags{display:grid;grid-template-columns:repeat(9,1fr);gap:12px 6px;margin-top:16px}.ag{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:18px;color:rgba(255,255,255,.8);white-space:nowrap}.ag .ic{width:46px;height:46px}
.marks{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:10px}.marks i{font-style:normal;display:inline-flex;align-items:center;gap:6px;font-size:22px;color:rgba(255,255,255,.66)}.marks .ic{width:30px;height:30px;position:relative;top:-2px}.marks .ic *{vector-effect:non-scaling-stroke;stroke-width:1.3px}.en .marks{gap:8px 10px}.en .marks i{gap:4px;font-size:20px}.en .grp .marks .ic{width:26px;height:26px}
.modes.six{margin-top:56px;display:flex;flex-direction:column;gap:30px}.grp{background:#0e0e0e;border:1px solid rgba(248,225,142,.16);border-radius:22px;padding:4px 26px}.modes.six .mode{padding:21px 0}.grp .mode:last-child{border-bottom:0}.chs{display:grid;grid-template-columns:repeat(7,1fr);gap:22px 12px;margin-top:22px}.ch{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:22px;color:rgba(255,255,255,.8);white-space:nowrap}.ch .ic{width:48px;height:48px}
.modes .mode span{white-space:pre}`;

// each title line stays on one line (11-01): a title that would run over is shrunk until it fits
const FIT = `<script>for (const m of document.querySelectorAll(".motto")) { let f = 18; while ([...m.children].some((x) => x.scrollWidth > m.clientWidth) && f > 5) m.style.fontSize = (f -= .5) + "px"; }</script><script>for (const h of document.querySelectorAll("h1")) { let f = parseFloat(getComputedStyle(h).fontSize); while (h.scrollWidth > h.clientWidth && f > 40) h.style.fontSize = (f -= 2) + "px"; }</script>`;

for (const l of ["zh", "en"]) {
  const c = T[l];
  fs.writeFileSync(`posters_${l}.html`, `<!doctype html><meta charset="utf-8">${FONTS}<style>${CSS}${TYPE}</style><body class="${l}">${net(c)}${agenda(c)}${FIT}</body>`);
}

// link-preview cards (11-02): WhatsApp through Loop shows no attached pictures, but a link alone in a message gets a
// large preview from its page's og:image. Each poster has a page (../site/posters/<lang>/<name>.html) whose preview is a
// 1200x630 card made here; `node posters.mjs` writes og_<lang>.html (shot at 1200x1260, cut into og-<name>.png) and the pages
const OG = {
  zh: { network: { title: "如何找到*同频伙伴*？", line: "1000+ AI builders · query · knock · mode", desc: "把你的上下文交给 a network：别人的 agent 先了解你，对上了再连。" },
    agenda: { title: "如何上手*硬核大会*？", line: "52 场分享 · 59 位讲者与主持 · 200+ 开源项目", desc: "说你在解决的问题，找到相关场次、讲者的项目和 repo，给讲者留言。" } },
  en: { network: { title: "1,000+ AI builders\n1-second icebreakers", line: "your context · query · knock · mode", desc: "Hand a network your context: others' agents learn about you first, and you connect on a match." },
    agenda: { title: "More *hands-in/up* at the\nmost *hands-on* conference", line: "52 sessions · 59 speakers & hosts · 200+ OSS projects", desc: "Say what you're solving; find the sessions, the speakers' projects and repos, and message the speakers." } },
};
const OGCSS = `.pair{display:inline-flex;align-items:center}.pair img{width:56px;height:56px;border-radius:14px;box-shadow:0 0 0 4px #060606}.pair .p1{position:relative;z-index:2}.pair .p2{margin-left:-9px}*{box-sizing:border-box}html,body{margin:0;background:#060606}body{font-family:${SANS};color:rgba(255,255,255,.96)}
.og{width:1200px;height:630px;position:relative;overflow:hidden;background:#060606;padding:56px 72px;display:flex;flex-direction:column;padding-right:420px}
.og .shot{position:absolute;right:64px;top:48px;width:300px;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.18);transform:rotate(3deg)}
.og header{display:flex;align-items:center;gap:14px;font-size:26px;font-weight:500}.og .lock{display:inline-flex;align-items:center;gap:14px}.og .lock img{width:48px;height:48px;border-radius:12px}
.og .mark{font-family:"a network mark",ui-rounded,sans-serif;font-size:29px}.og .x{font-style:normal;color:rgba(255,255,255,.45);font-weight:300}
.og h1{margin:auto 0 0;font-size:78px;line-height:1.08;font-weight:800;letter-spacing:-2px;white-space:nowrap}.og h1 em{font-style:normal;color:#F8E18E}
.og p{margin:28px 0 0;padding-top:22px;border-top:1.5px solid rgba(248,225,142,.4);font-size:24px;white-space:nowrap;color:rgba(255,255,255,.66);font-family:"SF Mono","JetBrains Mono",Menlo,monospace}
@font-face{font-family:"a network mark";src:url(data:font/woff2;base64,${fs.readFileSync(new URL("fonts/quicksand-mark.woff2", SITE)).toString("base64")}) format("woff2");font-weight:500}`;
const NAMES = { network: "1-network", agenda: "2-agenda" };
for (const l of ["zh", "en"]) {
  fs.writeFileSync(`og_${l}.html`, `<!doctype html><meta charset="utf-8">${FONTS}<style>${OGCSS}${TYPE}</style><body class="${l}">${["network", "agenda"].map((k) => `<section class="og"><img class="shot" src="data:image/png;base64,${fs.readFileSync(new URL(`posters/${l}/${NAMES[k]}.png`, SITE)).toString("base64")}"><header>${PAIR}</header><h1>${hot(OG[l][k].title)}</h1><p>${esc(OG[l][k].line)}</p></section>`).join("")}${FIT}</body>`);
  for (const k of ["network", "agenda"]) {
    const o = OG[l][k], name = NAMES[k], title = o.title.replace(/\n/g, " · ");
    fs.writeFileSync(new URL(`posters/${l}/${name}.html`, SITE), `<!doctype html>
<html lang="${l === "zh" ? "zh-CN" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · a network</title>
<meta name="description" content="${esc(o.desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="AIE Shanghai × a network">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(o.desc)}">
<meta property="og:url" content="https://aie.and.bot/posters/${l}/${name}">
<meta property="og:image" content="https://aie.and.bot/posters/${l}/og-${k}.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="https://aie.and.bot/posters/${l}/og-${k}.png">
<style>html,body{margin:0;background:#060606}main{max-width:540px;margin:0 auto}img{display:block;width:100%;height:auto}a{display:block;padding:18px;text-align:center;font:600 16px -apple-system,"PingFang SC",sans-serif;color:#F8E18E;text-decoration:none}</style>
</head><body><main><img src="${name}.png" alt="${esc(title)}"><a href="https://aie.and.bot/">aie.and.bot</a></main></body></html>
`);
  }
}
