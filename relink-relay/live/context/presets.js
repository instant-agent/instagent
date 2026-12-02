// Preset people (11-29, moved from index.js): the network's prepared profiles of speakers and other public people, read
// from KV with a short cache, the facts and guide a turn is given about one, and which of their items wait for a yes.
import { doStub } from "../worker-runtime.js";
import { linkLabel } from "./person-cards.js";
import { agendaHM } from "../network/agenda-format.js";

// Preset people (11-03, the user: "speaker的信息，在正式环境就只是预置…能搜索到，但不能以bot名义回答"; "旧讲者也是作为预置，但是搜索
//不到了，除非他们自己重新加入进来"): KV presets {handle: {node, name, hidden}}. Someone preset is found from what was
// gathered in public, and the network speaks about them, in the third person: their own bot never answers, is never
// named as the one speaking, gets no knock, message or mailbox note, and no one's conversation reaches it. Wanting to
// meet them gets their public pages and where their talk is, never "not here yet" ("尽量不要让用户感觉好像遇不到其他人").
// hidden: in no search or matching until they join again. Joining (POST /admin/list/<h>) ends it.
export var presetCache = { v: null, at: 0 };

export async function presetsAll(env) {
  if (presetCache.v && Date.now() - presetCache.at < 6e4) return presetCache.v;
  presetCache.v = await env.RL.get("presets", "json").catch(() => null) || {};
  presetCache.at = Date.now();
  return presetCache.v;
}

export async function presetOf(env, h) { return (await presetsAll(env))[String(h || "").toLowerCase()] || null; }

// after presetsAll ran in this isolate (find, the agent turn, matching)
export function presetNow(h) { return presetCache.v?.[String(h || "").toLowerCase()] || null; }

// where to find someone preset: their public pages and their talk (time, room, title), as facts for the network
export async function presetFacts(env, h, zh = true) {
  const pre = await presetOf(env, h) || {}, st = doStub(env.PERSON, h);
  const sl = await st.sourceList({ others: true }).catch(() => null), name = sl?.name || pre.name || h;
  const seen = new Set(), links = [];
  const add = (label, url) => { const u = String(url || ""); if (!/^https:\/\//.test(u) || seen.has(u.replace(/\/$/, "")) || links.length >= 4 || /ai\.engineer\/shanghai\/2026\/?$|onepager\.and\.bot/.test(u)) return; seen.add(u.replace(/\/$/, "")); links.push({ label, url: u }); };
  for (const [k, u] of Object.entries(sl?.links || {})) add(/linkedin/i.test(k + u) ? "LinkedIn" : /(^|\.)(x|twitter)\.com/.test(u) ? "X" : /github/i.test(u) ? "GitHub" : k, u);
  for (const x of sl?.sources || []) add(linkLabel(x, zh), x.url);
  const node = pre.node || "aie-shanghai-2026", talks = await env.RL.get(`talks:${node}`, "json").catch(() => null) || [];
  const nm = (x) => String(typeof x === "object" ? [x?.en, x?.cn, x?.zh].join(" ") : x || "").toLowerCase();
  const mine = talks.filter((t) => (t.speakers || []).some((q) => q.handle === h || (name && nm(q.name).includes(String(name).toLowerCase().split(/[\s（(]/)[0])))).slice(0, 2);
  const talk = mine.map((t) => `${agendaHM(t.start)}${t.room ? ` ${t.room}` : ""}: ${zh ? t.title || t.title_en : t.title_en || t.title}`);
  return { handle: h, name, links, talk };
}

export function presetGuide(f, zh) {
  const pages = f.links.map((x) => `${x.label}: ${x.url}`).join("\n"), talk = f.talk.join("\n");
  if (zh) return [`${f.name} 的资料来自会议和 TA 的公开主页。`, talk && `TA 的分享：\n${talk}\n可以去现场找 TA。`, pages && `TA 的公开主页：\n${pages}`].filter(Boolean).join("\n\n");
  return [`What I know of ${f.name} is from the event and their public pages.`, talk && `Their talk:\n${talk}\nYou can catch them there.`, pages && `Their public pages:\n${pages}`].filter(Boolean).join("\n\n");
}

// a request held for someone preset (connKnockSend): a direct conversation once they receive and agree, and where their
// talk is meanwhile; neither "passed on" nor "can't pass it on" (11-05, the user)
export function presetHeld(f, zh) {
  const talk = (f.talk || []).join("\n");
  if (zh) return [`等 ${f.name} 收到并同意后，你们就可以直接对话，TA 同意了我会告诉你。`, talk && `TA 的分享：\n${talk}\n也可以到时候当面聊。`].filter(Boolean).join("\n\n");
  return [`Once ${f.name} receives it and agrees, you can talk directly; I'll tell you when they do.`, talk && `Their talk:\n${talk}\nYou can also catch them there.`].filter(Boolean).join("\n\n");
}

// the same for the harness's model, as facts to say in its own words (hConn knock / tell)
export function presetHeldInfo(pk, g, note) {
  return `Kept: the request to meet @${pk} (${g.name})${note ? ", with the asker's words," : ""}${g.again ? " (already kept from before)" : ""} reaches ${g.name} when they come to their bot here (it was made from public material); once ${g.name} receives it and agrees, the two can talk directly, and the asker is told when they do. Where to find ${g.name} meanwhile: ${JSON.stringify({ talk: g.talk || [], public_pages: g.links || [] })}. Tell the asker in your own words only that once ${g.name} receives it and agrees they can talk directly (and you will tell them when), then where their talk is to meet in person, e.g. "等 ${g.name} 收到并同意后，你们就可以直接对话，TA 同意了我会告诉你。" then the talk and "也可以到时候当面聊。". Never say it was sent, forwarded or passed on, and never say it was not or cannot be; never that they are absent, not joined or unreachable.`;
}
