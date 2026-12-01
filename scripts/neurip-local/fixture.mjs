// LOCAL ONLY, NEVER DEPLOY. Fictional people and events for the neu.rip personal page's Mutual tab, written into a local
// relay and a local copy of the public context library (D1) by scripts/neurip-local. Every name, institution, paper and
// line below is made up; none of it describes a real person.

export const OWNER = "yusen";

// the relay directory (KV "dir", written through the _registry object): the owner and the people around them
export const PEOPLE = [
  { handle: OWNER, name: "Yusen", affiliation: "Local Fixture Lab", city: "Sydney" },
  { handle: "mira-castell", name: "Mira Castell", affiliation: "Northwind Institute of Learning (fictional)", city: "Sydney" },
  { handle: "teo-almeida", name: "Teo Almeida", affiliation: "Lakeside Robotics Lab (fictional)", city: "Atlanta" },
  { handle: "priya-venn", name: "Priya Venn", affiliation: "Harbor City University (fictional)", city: "Sydney" },
  { handle: "jonah-reyes", name: "Jonah Reyes", affiliation: "Quillfeather AI (fictional)", city: "Paris" },
  { handle: "lina-osei", name: "Lina Osei", affiliation: "Cedar Valley Institute (fictional)", city: "Sydney" },
  { handle: "ravi-mor", name: "Ravi Mor", affiliation: "Bluegate Systems (fictional)", city: "Atlanta" },
];

// connections, in order. knock: from -> to, waiting. accept: the knock answered by `to`. lines: [by, text] after accept
export const CONNECTIONS = [
  { from: "mira-castell", to: OWNER, note: "Saw your card about office agents. I work on context maps for spreadsheets; coffee near Hall 2 on Tuesday?" },
  { from: "lina-osei", to: OWNER, note: "We are benchmarking agents on long enterprise forms and would love your view on what breaks first." },
  { from: OWNER, to: "teo-almeida", note: "Your robot-planning poster looked close to how we route office tasks. Up for a quick chat after the session?" },
  { from: "priya-venn", to: OWNER, note: "Hi Yusen, I study how agents remember a workspace across days. Would be glad to compare notes.", accept: true,
    lines: [["priya-venn", "Thanks for accepting! Are you around the poster hall on Wednesday morning?"], [OWNER, "Yes, from 10:00. Let's meet at board 41."], ["priya-venn", "Great, see you there. I'll bring the memory-eval slides."]] },
  { from: OWNER, to: "jonah-reyes", note: "Your team's tool-use dataset looks useful for our office agents. Could we talk licensing?", accept: true,
    lines: [["jonah-reyes", "Happy to. The dataset is open for research; commercial use needs a short form."], [OWNER, "Perfect, can you send the form link here?"]] },
];

// the owner's own log (self|<owner>, PersonLog rows): whom they looked at. Newest last
export const VIEWED = [
  { kind: "search", data: { need: "agents for enterprise spreadsheets", drawn: ["mira-castell", "lina-osei"], why: { "mira-castell": "Context maps agents reuse over the same spreadsheets", "lina-osei": "Benchmarks agents on long enterprise forms" } } },
  { kind: "open", data: { who: "ravi-mor", from: { kind: "search", query: "agent observability in production", n: 1, why: "Builds tracing for multi-step agents" } } },
  { kind: "open", data: { who: "teo-almeida", from: { kind: "search", query: "planning for task routing", n: 2, why: "Plans long tasks for warehouse robots" } } },
  { kind: "knock", data: { to: "teo-almeida" } },
  { kind: "open", data: { who: "priya-venn", from: { kind: "chat" } } },
];

// the public context library (site binding PC): rows under the ids PROFILES.yusen points at (near, events), with
// fictional people, papers and sessions, so /me's near and events read back filled
export const PC_PEOPLE = [
  { id: "557185", pid: "152978", name: "Ada Lindqvist", inst: "Fjordline University (fictional)", venue: "Sydney", title: "Do Enterprise Agents Need Context to Infer Business Rules?", topic: "Agents" },
  { id: "67868", pid: "151711", name: "Marco Bellweather", inst: "Ironbridge Research (fictional)", venue: "Atlanta", title: "Diagnosing IT Incidents with Tool-Using Agents", topic: "Agents" },
  { id: "524254", pid: "154336", name: "Hana Okabe", inst: "Eastbay Institute of Technology (fictional)", venue: "Sydney", title: "Context Maps: Reusable Document Structure for Agents", topic: "Retrieval" },
  { id: "239584", pid: "139577", name: "Samuel Ferreira", inst: "Greenway College (fictional)", venue: "Sydney", title: "LedgerBench: End-to-End Finance Spreadsheet Tasks for Agents", topic: "Benchmarks" },
  { id: "559337", pid: "154254", name: "Wen Liqiao", inst: "Summit Peak Lab (fictional)", venue: "Sydney", title: "Personal Agents that Learn Reusable Skills", topic: "Agents" },
  { id: "512483", pid: "139133", name: "Clara Novak", inst: "Riverside Polytechnic (fictional)", venue: "Paris", title: "WorkspaceArena: Agents Across the Files of a Real Workspace", topic: "Benchmarks" },
  { id: "533370", pid: "139606", name: "Dmitri Haas", inst: "Northgate Games Lab (fictional)", venue: "Atlanta", title: "A Dataset of Professional Tactical Shooter Play for World Models", topic: "World models" },
];
export const PC_SESSIONS = [
  { id: "sydney:137523", venue: "Sydney", kind: "Workshop", title: "Workshop on Agents at Work (fictional)", start: "2026-12-08T23:00:00.000Z", end: "2026-12-09T06:00:00.000Z", room: "Hall 2 (fixture)" },
  { id: "atlanta:137579", venue: "Atlanta", kind: "Workshop", title: "Context Engineering for Enterprise LLMs (fictional)", start: "2026-12-09T14:00:00.000Z", end: "2026-12-09T22:00:00.000Z", room: "Room C1 (fixture)" },
  { id: "atlanta:137775", venue: "Atlanta", kind: "Social", title: "Office Agents Builders Social (fictional)", start: "2026-12-10T23:00:00.000Z", end: "2026-12-11T01:00:00.000Z", room: "Lobby (fixture)" },
];
