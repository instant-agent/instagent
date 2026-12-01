#!/usr/bin/env node
// Export the current state of a running or finished experiment without re-running it:
// every owner's active event intents, interest sets, dialogues with turns, and outbox.
// Same file shape as experiment.mjs writes, so the analysis pages can read either.
//
//   ADMIN_KEY=… node scripts/export-run.mjs [poolDir] [--extra dir] --base URL --seed N [--mode social] [--log run.log] [--out file]
//
// --log: the experiment's console log; its "• handle city aspect style topic [parties]" lines
//        rebuild the `assigned` list (the running script keeps it only in memory).

import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Agent, fetch as ufetch } from "undici";
import { handleOf } from "./neurips.mjs";
import { loadParties } from "./social.mjs";

const dispatcher = new Agent({ headersTimeout: 0, bodyTimeout: 0 });
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const POOL = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) || "../Intercontext/relink-relay/pool/agents";
const EXTRA = opt("extra", null), BASE = opt("base", "http://127.0.0.1:8800"), SEED = Number(opt("seed", "0")), MODE = opt("mode", "intent"), LOG = opt("log", null);
const KEY = process.env.ADMIN_KEY;
if (!KEY) { console.error("ADMIN_KEY is required"); process.exit(1); }

async function req(method, path, { token, body, admin } = {}) {
  const h = { "content-type": "application/json" };
  if (admin) h["x-admin-key"] = KEY;
  if (token) h.authorization = `Bearer ${token}`;
  const r = await ufetch(BASE + path, { method, headers: h, body: body && JSON.stringify(body), dispatcher });
  const t = await r.text();
  try { return { status: r.status, data: JSON.parse(t) }; } catch { return { status: r.status, data: t }; }
}
async function pool(items, k, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: k }, async () => { while (i < items.length) { const j = i++; out[j] = await fn(items[j]); } }));
  return out;
}
const dirHandles = (dir) => readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => handleOf(JSON.parse(readFileSync(join(dir, f), "utf8")), f)).filter(Boolean);
const handles = [...dirHandles(POOL), ...(EXTRA ? dirHandles(EXTRA) : [])];

// Assignments from the run log (social: "• handle city aspect style topic [p1,p2]"; intent: "• handle aspect style topic").
const assignedByHandle = {};
if (LOG && existsSync(LOG)) {
  for (const line of readFileSync(LOG, "utf8").split("\n")) {
    const m = line.match(/^• (\S+)\s+(.*)$/); if (!m) continue;
    const parts = m[2].trim().split(/\s+/);
    if (MODE === "social") {
      const [city, aspect, style, ...rest] = parts; const topic = rest.join(" ");
      const pm = topic.match(/\[([^\]]*)\]\s*$/);
      assignedByHandle[m[1]] = { handle: m[1], city, aspect, style, topic: pm ? topic.slice(0, pm.index).trim() : topic, parties: pm ? pm[1].split(",").filter(Boolean) : [] };
    } else { const [aspect, style, ...rest] = parts; assignedByHandle[m[1]] = { handle: m[1], aspect, style, topic: rest.join(" ") }; }
  }
}

const out = { at: new Date().toISOString(), seed: SEED, mode: MODE, partial: true, ...(MODE === "social" ? { parties_file: loadParties().file } : {}), assigned: [], people: {} };
await pool(handles, 6, async (h) => {
  const token = (await req("POST", "/admin/tokens", { admin: true, body: { typ: "member", handle: h, sub: `h:${h}`, scopes: ["credential:read", "mailbox:read"], tier: "role_verified" } })).data.token;
  const beacon = (await req("GET", `/a/${h}/.well-known/andbot-beacon.json`)).data;
  if (!beacon || !beacon.headline) return;
  const dialogues = (await req("GET", "/v0/me/dialogues", { token })).data.dialogues || [];
  for (const d of dialogues) d.turns = ((await req("GET", `/v0/me/dialogues/${d.thread}`, { token })).data.turns || [])
    .map((t) => ({ dir: t.dir, text: t.envelope.body.text, data: (t.envelope.body.parts || []).find((x) => x.kind === "data")?.data, outcome: t.envelope.outcome, assessment: t.envelope.assessment, from: t.envelope.from?.sub, reader: t.envelope.reader?.headline }));
  const intents = ((await req("GET", "/v0/me/intents", { token })).data.intents || []).filter((i) => i.kind === "event" && i.status === "active");
  for (const i of intents) i.interests = (await req("GET", `/v0/me/intents/${i.id}/interests`, { token })).data.interests;
  const outbox = (await req("GET", `/admin/agents/${h}/outbox`, { admin: true })).data.outbox || [];
  out.people[h] = { headline: beacon.headline, themes: (beacon.themes || []).map((t) => t.label), seeking: beacon.seeking, presence: beacon.presence, intents, dialogues, outbox };
  const a = assignedByHandle[h] || {};
  const mine = intents.find((i) => (MODE === "social" ? i.scope?.mode === "social" : i.scope?.mode !== "social"));
  if (mine) out.assigned.push({ ...a, handle: h, intent: mine.id, title: mine.title, ...(MODE === "social" && !a.city ? { city: mine.scope?.city } : {}) });
});
mkdirSync("data/experiments", { recursive: true });
const file = opt("out", `data/experiments/${out.at.slice(0, 10)}-seed${SEED}${MODE === "social" ? "-social" : ""}.json`);
writeFileSync(file, JSON.stringify(out, null, 2));
const all = Object.values(out.people);
const runIntents = new Set(out.assigned.map((a) => a.intent));
const opened = all.flatMap((p) => p.dialogues.filter((d) => d.opened_by === "me" && runIntents.has(d.intent_id)));
console.log(JSON.stringify({
  people: all.length, intents: out.assigned.length, dialogues: opened.length, turns: opened.reduce((a, d) => a + d.turns.length, 0),
  closed: opened.filter((d) => d.outcome?.mine && d.outcome?.theirs).length,
  outcomes: opened.reduce((a, d) => { const k = `${d.outcome?.mine?.decision || "-"}/${d.outcome?.theirs?.decision || "-"}`; a[k] = (a[k] || 0) + 1; return a; }, {}),
  owner_cards: all.reduce((a, p) => { for (const o of p.outbox) a[o.kind] = (a[o.kind] || 0) + 1; return a; }, {}),
  file,
}, null, 2));
