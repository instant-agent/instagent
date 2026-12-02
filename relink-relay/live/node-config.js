// What an event brings to the shared network, as data (11-21, the user, on a review that found event content written
// into the shared code and neu.rip rebuilding parts of it: "不能写死，还是要按照原始构建分别加固和接通、所有的欢迎语、上下文公共库，
// 都只是插件，都可以配置的"). The network's functions (chat, context, matching, IM) are the same for every event; an
// event is one entry here, and a third event is a new entry, not new branches in the code.
//
// An entry's parts ("plug-ins"), each optional:
//   name      what the event is called in a sentence
//   self      what the network calls itself there (else "a network at <name>")
//   page      the welcome its web page shows above the chat (the model is told, so it does not greet twice)
//   site      where its pages and card links live
//   clock     the event's own clock, when it has one place: [hours from UTC, label]
//   library   its public context library: the D1 binding, the Vectorize binding of its papers, each venue's clock,
//             the official venue dates when published, and the source its facts are cited to
//   pageGuides  its own web page binds chat apps and shows how to ask, so the network says nothing of either there
//   venue     its own on-site facts. true: AIE Shanghai's built-in WiFi, floor map and help (index.js WELCOME_ANS, also the
//             fixed answers before any model); an object: named facts as text, e.g. {"Sydney WiFi": "...", "Sydney address":
//             "...", "Atlanta lunch": "..."}, which the welcome tool hands the model to answer from (a KV record node:<id> can
//             add them without a deploy). An event without them says it does not know (11-23 conversation test: Sydney's and Atlanta's WiFi, coffee, lunch and address
//             were all answered with AIE Shanghai's Hilton WiFi and StepFun Lounge)
//   hello     the welcome it sends first in a chat app, and its menu. true: AIE Shanghai's built-in one (index.js WELCOME);
//             an object {zh: {head, items, tail, ...}, en, url}: its own; none: no fixed welcome, the first message is
//             answered as any other (11-28: neu.rip's WeChat account greeted people with "欢迎来到 AI Engineer Shanghai")
//   about     what the network says about itself there: terms of use, how long it runs, what happens to their data, who made
//             it. true: AIE Shanghai's built-in ones (service-info.js: its terms page, the 72 hours, the drink code);
//             an object {text, terms_url}: its own, as stated; none: nothing is promised, the answer is that these are
//             not set for this event (11-28: a NeurIPS contact was told AIE Shanghai's 72 hours and terms page)
//   connPicture  the picture two people get when both said yes (conncard.js). true: AIE Shanghai's (its copy says "at AIE
//             Shanghai", its foot "a network@aie.sh"); none: no picture, the event's own page shows the connection (11-29,
//             the user, on NeurIPS people in the test environment getting it: "这还在推aie的卡…你做的是neurips的网络")
//   via       what a line passed on between two people says it came through, "(via …)" under it; none: "a network"
//   join      "open" (anyone who comes through its page or link) or "invite" (index.js inviteOnly). This one part is
//             read from the entry here (or the INVITE_NODES variable) only: a KV record does not open or close an event yet.
// The KV record node:<id> (PUT /admin/node/<id>) lays over an entry field by field (nodeConf), so a part can be
// changed, or a new event described, without a deploy; bindings named in `library` must exist in wrangler.toml.
import { LUMA } from "./luma-neurips.js";
import { VENUE_NEURIPS } from "./venue-neurips.js";
export const NODE_PLUGINS = {
  "aie-shanghai-2026": {
    name: "AIE Shanghai",
    page: { welcome: "Welcome to AI Engineer Shanghai", shows: "programme, WiFi & venue, help, networking" },
    site: "https://aie.and.bot",
    clock: [8, "Shanghai time (UTC+8)"],
    venue: true,
    hello: true,
    about: true,
    connPicture: true,
    join: "open",
  },
  "neurips-2026": {
    name: "NeurIPS 2026",
    // 11-28, the user: at NeurIPS the bot is instagent ("机器人的地方也要改，就是 instagent")
    // 11-30, the user: "都改成 我是 a network，人和智能体同在的网络，这里有许多 instagent，可以更快速的建立关系，找到共鸣"
    self: "a network",
    intro: {
      zh: "我是 a network，人和智能体同在的网络；这里有许多 instagent，可以更快地建立关系、找到共鸣。",
      en: "I'm a network, where people and agents are together. There are many instagents here, so you can build relationships faster and find people who resonate with you.",
    },
    via: "instagent",
    // what it says about itself (11-28, the user's terms for NeurIPS, after AIE Shanghai's: the party is instagent, "一个社区
    // agent 开发者项目"; "不是为会议搭建，是为参会作者、参会者搭建"; "无需会议结束，就是随时可以清除"; "用户可以继续使用，至少 3 个月免费"; "不以盈利为目的，与 NeurIPS 官方无关，这个要加"). The line about
    // ticking to agree comes with the tick on neu.rip's page, not before
    about: { text: [
      "- The service: built by instagent, a community project of agent developers, for the authors and attendees of NeurIPS 2026, to help them find each other and share context. It is built for these people, not for the conference: never say it was built for NeurIPS or for the event. instagent is not operated for profit, and is not affiliated with NeurIPS or its organizers; it has nothing to do with conference tickets.",
      "- Cost and term: free. It does not end with the conference: people can keep using it afterwards, free for at least 3 months.",
      "- Accuracy: answers, recommendations and introductions are generated by AI, with no guarantee that they are accurate or complete; people should verify them.",
      "- Data: what a person submits is stored on Cloudflare, encrypted in transit, and used only to introduce them to other attendees and connect them. They can have it deleted at any time, during the conference or after; otherwise it is kept when the conference ends, so they can go on using it. They can see and change it on their own page.",
      "Nothing beyond these is set out: for anything else about the service (a date it ends, who to contact), say it is not set out yet.",
    // the full text is neu.rip's own terms page (neurips-site/site/terms.html, 11-28), which says the same
    ].join("\n"), terms_url: "https://www.neu.rip/terms" },
    site: "https://www.neu.rip",
    // where a member sees and changes what their card holds: their own host's settings page (interface, 11-25: the
    // sign-in is a cookie on the host they claimed on, so the handle's host and not www); {handle} is theirs
    own_page: "https://{handle}.neu.rip/context",
    library: {
      db: "PC_NEURIPS", vec: "PC_NEURIPS_VEC", svec: "PC_NEURIPS_SVEC", source: "neurips.cc",
      // neurips.cc shows every venue in AEDT; the library keeps UTC, and answers give each venue's own clock (early December)
      venues: { Sydney: [11, "Sydney time (AEDT)"], Atlanta: [-5, "Atlanta time (EST)"], Paris: [1, "Paris time (CET)"] },
      officialDates: {
        source: "https://neurips.cc/Conferences/2026/Dates",
        venues: { Sydney: ["2026-12-06", "2026-12-12"], Atlanta: ["2026-12-09", "2026-12-13"], Paris: ["2026-12-09", "2026-12-13"] },
      },
    },
    join: "invite",
    // hidden figures (11-30, the user: "我们可以直接增加一种 hidden figure 吧，他的身份可以在没有相互加之前是隐的。现在我们只是
    // 暂时把这个模式用在了所有人身上，回头把所有人的状态打开就好了"): everyone here is a figure to whoever they are not connected
    // with (network/hidden-figure.js, HIDDEN_FIGURES). Opening everyone is the node's KV record saying identity "open"; one
    // person open early is in its record's `open` list
    identity: "hidden",
    // the days a simulation walks (network/sim-clock.js, test environment): the first day of the main conference on the
    // main venue's clock (Sydney: Dec 6 Expo, Dec 7 Tutorials, Dec 8-10 Main Conference)
    sim: { day1: "2026-12-08", tz: 11, city: "Sydney", clock: "Sydney time (AEDT)" },
    // its on-site facts per venue (venue-neurips.js, 11-23): keys start with the city, or "All venues"
    venue: VENUE_NEURIPS,
    // its page binds chat apps and shows how to ask: the network adds no lines about apps or asking (11-23)
    pageGuides: true,
    // its preset agents (preset-agents.js, 11-23): the event's own content answered from the library above (and the agenda
    // from the Luma side events too), by what is asked
    presetAgents: [
      { handle: "neurips-agenda", name: "NeurIPS 2026 Agenda", mode: "agenda", holds: "the schedule: the official programme (sessions, workshops, tutorials, invited talks, orals, poster sessions, socials, expo; times, rooms, venues, what is on now or next) and the side events listed on Luma", events: LUMA },
      { handle: "neurips-papers", name: "NeurIPS 2026 Papers", mode: "papers", holds: "every accepted paper: title, abstract, authors, topic, oral or poster slot, full-text link" },
    ],
  },
};
// the closed test nodes (sims for walks and evals, 11-27): their page is neu.rip's, so they take its page parts (no lines
// about chat apps or asking, its site and settings page); how they are joined stays as it was (their member lists), and
// they have no library or preset agents of their own
for (const id of ["sim-lab", "conn-test"]) {
  const n = NODE_PLUGINS["neurips-2026"];
  // and how the network names and introduces itself there (11-30: a sim node had neither, and its greetings were made up)
  NODE_PLUGINS[id] = { name: id, site: n.site, own_page: n.own_page, via: n.via, pageGuides: true, identity: n.identity, self: n.self, intro: n.intro };
}
// an event's entry with its KV record laid over it; an unknown event is an open one with its id for a name
// (venue in the stored record is facts (an object) or on/off (a boolean); a string there is the node's label, as the
// node admin writes "Atlanta · Sydney · Paris", and never replaces the facts. 11-25: on staging that label stood in
// for the 47 NeurIPS facts, and every venue question was answered "no on-site facts")
export function nodeConf(node, rec = null) {
  const base = NODE_PLUGINS[node] || { name: node || "", join: "open" }, r = rec && typeof rec === "object" ? rec : {};
  const over = (k) => r[k] && typeof r[k] === "object" && !Array.isArray(r[k]) ? { ...base[k] || {}, ...r[k] } : r[k] ?? base[k];
  return { id: node, name: typeof r.name === "string" && r.name && r.name !== node ? r.name : base.name, self: over("self"), page: over("page"), site: over("site"), own_page: over("own_page"), clock: over("clock"), library: over("library"), sim: over("sim"), hello: over("hello") || false, about: over("about") || false, connPicture: over("connPicture") || false, via: over("via") || "", venue: (r.venue == null || typeof r.venue === "object" || typeof r.venue === "boolean" ? over("venue") : base.venue) || false, join: over("join") || "open" };
}
export const nodesWith = (pred) => Object.keys(NODE_PLUGINS).filter((id) => pred(NODE_PLUGINS[id]));
