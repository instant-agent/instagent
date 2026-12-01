#!/usr/bin/env node
// Seed the NeurIPS 2026 node from the Intercontext research pool.
//
//   ADMIN_KEY=… node scripts/seed-neurips.mjs [poolDir] [--base http://127.0.0.1:8787] [--tick 0] [--limit N]
//
// For each researcher: create the address, admit them to `neurips-2026` by
// program listing (role author), draft beacon + evidence from their sources
// (issuer onboarding, LLM), put their poster session in the node layer, and host
// an intent agent. Addresses stay `addressed`: nobody has proven control yet, so
// they are listed to co-members of the node only, not to the whole network.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ASPECTS, NODE, handleOf } from "./neurips.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const POOL = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) || "../Intercontext/relink-relay/pool/agents";
const BASE = opt("base", "http://127.0.0.1:8787");
const TICK = Number(opt("tick", "0"));
const LIMIT = Number(opt("limit", "1000"));
const ROLE = opt("role", "author");
const CONCURRENCY = Number(opt("concurrency", "8"));
const REDO = args.includes("--redo");   // re-draft people who already have a beacon
const KEY = process.env.ADMIN_KEY;
if (!KEY) { console.error("ADMIN_KEY is required"); process.exit(1); }


async function admin(method, path, body) {
  const r = await fetch(`${BASE}/admin${path}`, { method, headers: { "x-admin-key": KEY, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

const files = readdirSync(POOL).filter((f) => f.endsWith(".json")).sort().slice(0, LIMIT);

const node = await admin("POST", "/nodes", NODE);
console.log(node.status === 201 ? `node ${NODE.id} created` : `node ${NODE.id}: ${node.data.error || node.status}`);
await admin("PUT", `/nodes/${NODE.id}/aspects`, { aspects: ASPECTS });

const summary = { created: 0, existing: 0, onboarded: 0, skipped: 0, hosted: 0, failed: [] };
// One Sonnet call per person (drafting beacon + evidence), run CONCURRENCY at a time.
async function seedOne(f) {
  const d = JSON.parse(readFileSync(join(POOL, f), "utf8"));
  const handle = handleOf(d, f);
  if (!handle) { summary.failed.push(`${f}: bad handle`); return; }
  try {
    const c = await admin("POST", "/addresses", { handle, name: d.name, tier: "role_verified", role: "researcher" });
    if (c.status === 201) summary.created++;
    else if (c.data.error === "handle_taken") summary.existing++;
    else throw new Error(`create: ${JSON.stringify(c.data)}`);

    const a = await admin("POST", `/nodes/${NODE.id}/admit`, { handle, method: ROLE === "author" ? "program_listing" : "operator", role: ROLE });
    if (a.status !== 200) throw new Error(`admit: ${JSON.stringify(a.data)}`);

    if (!REDO && c.data.error === "handle_taken") {
      const b = await fetch(`${BASE}/a/${handle}/.well-known/andbot-beacon.json`).then((r) => r.json()).catch(() => null);
      if (b?.themes?.length) { summary.skipped++; await admin("POST", `/agents/${handle}/host`, { tick_seconds: TICK }); console.log(`= ${handle} (already drafted)`); return; }
    }
    const o = await admin("POST", `/onboard/${handle}`, {
      node: NODE.id,
      meta: { name: d.name, affiliation: d.affiliation, focus: d.focus, city: d.city, session: d.session, links: d.links },
      sources: (d.sources || []).map((s) => ({ id: s.id, label: s.label, url: s.url, text: s.text })),
    });
    if (o.status !== 200) throw new Error(`onboard: ${JSON.stringify(o.data)}`);
    summary.onboarded++;

    const h = await admin("POST", `/agents/${handle}/host`, { tick_seconds: TICK });
    if (h.status !== 201) throw new Error(`host: ${JSON.stringify(h.data)}`);
    summary.hosted++;
    console.log(`✓ ${handle.padEnd(24)} ${o.data.beacon.headline.slice(0, 70)}`);
  } catch (e) {
    summary.failed.push(`${handle}: ${e.message}`);
    console.log(`✗ ${handle}: ${e.message.slice(0, 160)}`);
  }
}
let next = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (next < files.length) await seedOne(files[next++]); }));
console.log(JSON.stringify(summary, null, 2));
