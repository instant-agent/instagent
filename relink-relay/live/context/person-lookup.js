// Looking something up while answering (11-29, split from person-agent.js): an item of their own by id, a search in their
// material, a page or a repository, another member's passages. Every look keeps the asker's gate: contacts held from
// them stay withheld. PersonAgent.lookup calls this with itself.
import { doStub } from "../worker-runtime.js";
import { githubRepoText, memberPassages, namedIn, pageText, pronounOf } from "./lookup.js";
import { settingsOut } from "./retrieval.js";
import { findContacts, heldContactKeys, noContacts, withheldContacts } from "./share.js";

function visibleWebText(agent, text, gate) {
  if (gate.self) return text;
  const cleaned = settingsOut(text);
  if (gate.solo) return noContacts(cleaned);
  const contacts = findContacts(cleaned);
  if (!contacts.length) return cleaned;
  // A live source can contain contact details that were never in its saved copy.
  const held = heldContactKeys(contacts, agent.shareModes(), agent.shareOks(), gate.asker || null);
  for (const key of gate.contacts || []) held.add(key);
  return withheldContacts(cleaned, held);
}

export async function lookupFor(agent, target, onStart = null, gate = null) {
  if (!gate || (gate.allow !== null && !Array.isArray(gate.allow))) return null;
  const t = String(target || "").trim(), p = await agent.profile();
  const allowed = (it) => !gate?.allow || gate.allow.includes(`${it.source_id}|${it.url || ""}`);
  const pm = t.match(/^person:\s*@?([^|]+?)\s*(?:\|\s*(.+))?$/i);
  if (pm) {
    // a visitor on the person's own page (scene "visit", 11-30) is told about this person only: never another member
    if (gate.solo || !gate.reach || agent.env.INTERCONTEXT_NETWORK === "off") return null;
    // another member of the network: their own material, searched with the same retrieval as their own bot's,
    // for what agent bot asked (else the question)
    const pool = await agent.env.RL.get("dir", "json") || [];
    const h = pool.find((a) => a.handle === pm[1].trim().toLowerCase())?.handle || namedIn(pm[1], pool)[0];
    if (!h || h === p.handle) return null;
    // another person's material only as far as they open it to agent asker
    const g = gate.reach[h];
    if (g?.level !== "all" && g?.level !== "some") return null;
    if (onStart) await onStart();
    const [ps, pr, prof] = await Promise.all([memberPassages(agent.env, h, pm[2] || agent.lastQuestion || pm[1], 8, g), pronounOf(agent.env, h), doStub(agent.env.PERSON, h).profile().catch(() => ({}))]);
    if (!ps.length) return null;
    return { label: `${prof.name || h} (@${h}), their own material${pm[2] ? ` on: ${pm[2].slice(0, 80)}` : ""}`, text: `${pr ? `Pronoun: ${pr.zh} / ${pr.en} (${pr.basis})` : "Pronoun: none given, so refer to them by name"}\n${ps.map((y) => `- ${y}`).join("\n")}` };
  }
  const iq = t.match(/^item:\s*(C\d+)/i);
  if (iq) {
    const it = (await agent.ctx.storage.get("catalog:v2"))?.items?.find((x) => x.id.toLowerCase() === iq[1].toLowerCase());
    if (!it || !allowed(it)) return null;
    let text = it.read === "db" ? agent.itemText(it) : it.read === "file" ? await agent.fileText(it) : "";
    if (!text && it.url) {
      if (onStart) await onStart();
      const gh2 = it.url.match(/github\.com\/([^/?#]+)\/([^/?#]+)/i);
      text = gh2 ? await githubRepoText(gh2[1], gh2[2].replace(/\.git$/, "")) : await pageText(it.url);
      text = visibleWebText(agent, text, gate);
    } else if (text && !gate.self) {
      text = withheldContacts(text, gate.contacts ? new Set(gate.contacts) : await agent.contactHeld(null));
    }
    return text ? { label: `${it.title} (${it.url})`, text: text.slice(0, 16e3) } : null;
  }
  const sq = t.match(/^search:\s*(.+)$/i);
  // a bot that opens only part of its material looks up only its open files
  if (gate?.allow && !sq) {
    const u0 = (t.match(/https?:\/\/[^\s\]]+/) || [])[0];
    const cat = (await agent.ctx.storage.get("catalog:v2"))?.items || [];
    if (!u0 || !cat.some((it) => allowed(it) && it.url && String(it.url).replace(/\/$/, "") === u0.replace(/\/$/, ""))) return null;
  }
  if (sq) {
    if (onStart) await onStart();
    const rows = await agent.textSearch(sq[1].trim(), 10, gate?.allow ? new Set(gate.allow) : null);
    const heldC = gate?.self ? null : gate?.contacts ? new Set(gate.contacts) : await agent.contactHeld(null);
    return rows.length ? { label: `search: ${sq[1].trim()}`, text: rows.map((r) => `(${r.project}) ${heldC ? withheldContacts(r.snippet, heldC) : r.snippet}`).join("\n") } : null;
  }
  const url = (t.match(/https?:\/\/[^\s\]]+/) || [])[0];
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.host.replace(/^www\./, ""), src = p.sourceIndex || [];
  const owners = new Set(src.map((x) => (String(x.url).match(/github\.com\/([^/?#]+)/i) || [])[1]).filter(Boolean).map((x) => x.toLowerCase()));
  const hosts = new Set(src.map((x) => { try { return new URL(x.url).host.replace(/^www\./, ""); } catch { return ""; } }).filter((x) => x && !/^(x|twitter|linkedin|bsky)\.(com|app)$|^github\.com$/.test(x)));
  let text = "";
  if (host === "github.com") {
    const [, o, r] = u.pathname.split("/");
    if (!o || !r || !owners.has(o.toLowerCase())) return null;
    if (onStart) await onStart();
    text = await githubRepoText(o, r.replace(/\.git$/, ""));
  } else if (hosts.has(host) || host === "arxiv.org") {
    if (onStart) await onStart();
    text = await pageText(url);
  } else return null;
  text = visibleWebText(agent, text, gate);
  return text ? { label: url, text: text.slice(0, 16e3) } : null;
}
