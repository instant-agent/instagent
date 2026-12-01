#!/usr/bin/env node
// One-off staging operations for teammates (11-30), run from the "Staging eval" workflow so nobody holds a key:
//   node tests/staging-eval/ops.mjs invite <sim-handle> [--fresh]   a sign-in link for one named sim (sims.json), staging only
//   node tests/staging-eval/ops.mjs ask <handle> "<question>" [--node neurips-2026]
//        one question said as that person (a sim, or a stand-in for an imported real person: their knocks and notes are
//        recorded, never delivered); prints the reply
// What is printed also goes to the run's Summary page ($GITHUB_STEP_SUMMARY). No key is ever printed.
// Not here on purpose: links for real people (the same key signs production /i/ links) and qa-sim-* links
// (they would show the test environment code); those stay with the owner.
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Sim, StandIn, FORBIDDEN, RELAY } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SJ = JSON.parse(readFileSync(join(here, "sims.json"), "utf8"));
const NAMED = new Map(SJ.sims.map((s) => [s.handle, s.node]));
const isQa = (h) => /^qa-sim-\d{4}$/.test(h) && Number(h.slice(7)) <= (SJ.qa_sims?.count || 0);

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const [action, handle0, ...rest] = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1] === "--node"));
const handle = String(handle0 || "").trim().toLowerCase().replace(/^@/, "");

const summary = (md) => { console.log(md); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n"); };
const fail = (msg) => { summary(`**不行：** ${msg}`); process.exit(1); };

if (!/^[a-z0-9-]{2,40}$/.test(handle)) fail("handle 不对");
if (FORBIDDEN.has(handle)) fail(`${handle} 不能扮演`);

if (action === "invite") {
  if (!NAMED.has(handle)) fail(`${handle} 不是命名模拟号（sims.json 里的 ${[...NAMED.keys()].join("、")}）。真人和 qa-sim 的链接请找负责人。`);
  const key = process.env.NR_INVITE_KEY; if (!key) fail("缺少 NR_INVITE_KEY（staging-eval 环境的 secret）");
  const who = argv.includes("--fresh") ? `h${handle}.${randomBytes(3).toString("hex").slice(0, 4)}` : `h${handle}`;
  const sig = createHmac("sha256", key).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url");
  summary(`### ${handle} 的登录链接（staging 测试环境）\n\nhttps://${handle}.neu.rip/t/${who}.${sig}\n\n` +
    `节点：${NAMED.get(handle)}。${argv.includes("--fresh") ? "新设备：从头开始。" : "同一个链接再打开是同一个会话；要从头开始，勾选 fresh。"}模拟号的敲门和留言只记录，不会送到真人。`);
} else if (action === "ask") {
  const text = rest.join(" ").trim(); if (!text) fail("问题是空的");
  if (text.length > 2000) fail("问题太长（最多 2000 字）");
  const node = opt("--node", NAMED.get(handle) || (isQa(handle) ? SJ.qa_sims.node : "neurips-2026"));
  const sim = NAMED.has(handle) || isQa(handle);
  const who = sim ? new Sim(handle, node) : new StandIn(handle, node);
  await who.open(sim ? { reset: false } : undefined);
  const r = await who.say(text);
  if (r.error) fail(r.error);
  // picture cards come as [[img:/api/d/…]]: shown as images from where the chat runs (the sim's page, or the relay)
  const base = sim ? who.origin : RELAY;
  const body = r.reply.replace(/\[\[img:(\/[^\]\s]+)\]\]/g, (_, u) => `![](${base}${u})`);
  const exit = typeof r.exit === "string" ? r.exit : [r.exit?.layer, r.exit?.action].filter(Boolean).join("/") || JSON.stringify(r.exit || "?").slice(0, 80);
  const nCards = Array.isArray(r.cards) ? r.cards.length : (body.match(/!\[\]\(/g) || []).length;
  summary(`### ${sim ? "模拟号" : "替身（只记录、不送达）"} @${handle} · ${node}\n\n**问：** ${text}\n\n**答**（${(r.ms / 1000).toFixed(1)} 秒，走 ${exit}）：\n\n${body.split("\n").map((l) => "> " + l).join("\n")}\n` +
    (nCards ? `\n卡片：${nCards} 张\n` : "") + (r.knocks.length ? `\n敲门（${sim ? "只记录" : "只记录、不送达"}）：${r.knocks.join("、")}\n` : ""));
} else fail(`不认识的 action：${action}（invite / ask）`);
