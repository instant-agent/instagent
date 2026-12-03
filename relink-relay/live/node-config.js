// What a node (an event, a community, a team) brings to the agent, as data. The agent's functions (chat, context,
// channels) are the same everywhere; a node is one entry here, never a branch in the code.
//
// An entry's parts, each optional:
//   name      what the node is called in a sentence
//   self      what the agent calls itself there
//   intro     {zh, en}: how it says who it is, when asked
//   page      the welcome its web page shows above the chat (the model is told, so it does not greet twice)
//   site      where its pages and card links live
//   own_page  where a member edits what their card holds; {handle} is replaced by theirs
//   clock     the node's own clock, when it has one place: [hours from UTC, label]
//   pageGuides  its web page shows how to bind chat apps and how to ask, so the agent says nothing of either there
//   venue     named on-site facts as text, e.g. {"WiFi": "...", "Address": "..."}
//   hello     the first message in a chat app, and its menu: {zh: {head, items, tail}, en, url}; none: no fixed welcome
//   about     what the service says about itself: {text, terms_url}; none: the answer is that these are not set
//   via       what a line passed on between two people says it came through
//   join      "open" (anyone with its link) or "invite" (members only; INVITE_NODES overrides)
// The KV record node:<id> lays over an entry field by field (nodeConf), so a node can be described without a deploy.
// The open-source edition ships no entries: a personal agent needs none.
export const NODE_PLUGINS = {};
// A node's entry with its KV record laid over it; an unknown node is an open one with its id for a name.
// In the record, `venue` is facts (an object) or on/off (a boolean); a string there is only a label and never
// replaces the facts.
export function nodeConf(node, rec = null) {
  const base = NODE_PLUGINS[node] || { name: node || "", join: "open" }, r = rec && typeof rec === "object" ? rec : {};
  const over = (k) => r[k] && typeof r[k] === "object" && !Array.isArray(r[k]) ? { ...base[k] || {}, ...r[k] } : r[k] ?? base[k];
  return { id: node, name: typeof r.name === "string" && r.name && r.name !== node ? r.name : base.name, self: over("self"), page: over("page"), site: over("site"), own_page: over("own_page"), clock: over("clock"), hello: over("hello") || false, about: over("about") || false, via: over("via") || "", venue: (r.venue == null || typeof r.venue === "object" ? over("venue") : base.venue) || false, join: over("join") || "open" };
}
export const nodesWith = (pred) => Object.keys(NODE_PLUGINS).filter((id) => pred(NODE_PLUGINS[id]));
