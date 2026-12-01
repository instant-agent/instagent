#!/usr/bin/env node
// Production operations for teammates (12-01, the user: "也要创建生产环境用户"), run from the "Production ops" workflow
// (.github/workflows/prod-ops.yml). Its key sits only in the "prod-ops" environment, and every run waits for an approver.
//   node scripts/prod-ops.mjs invite --guest "Ada Lovelace"      someone not in the library, by name
//   node scripts/prod-ops.mjs invite --author 456327             an author, by their id in the public context library
//   node scripts/prod-ops.mjs invite --attendee att:eed7e15f2641 an attendee with no paper, by their attendee id
//   node scripts/prod-ops.mjs invite --handle ada                someone with their own address: https://ada.neu.rip/i/…
//   add --fresh for a new token (a new device: the person starts fresh)
// The link is a production invitation (www.neu.rip/i/…, the same token relink-onepager/neurips-site/invite.mjs signs): whoever
// opens it enters production as that person and makes their bot there. Printed and written to the run's Summary page; the
// key is never printed. No sims or test accounts here: production stays clean (11-30, the user: "生产是干净的新的").
import { createHmac, randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";

// handles whose address must never be signed from here: the owner's own and the network's
const FORBIDDEN = new Set(["yipeng", "www", "api", "admin", "ops", "mail", "img", "search", "hub", "t", "i"]);

const summary = (md) => { console.log(md); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n"); };
const fail = (msg) => { summary(`**不行：** ${msg}`); process.exit(1); };

export function signInvite(key, who) {
  return `${who}.${createHmac("sha256", key).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url")}`;
}

// what the invitation is for, as the site reads it (worker.js inviteOf): p<id>, a<12 hex>, g<base64url name>, h<handle>
export function inviteWho(kind, value) {
  const v = String(value ?? "").trim();
  if (kind === "author") { if (!/^\d{1,9}$/.test(v)) throw new Error("author 要填资料库里的数字 id"); return { who: `p${v}`, label: `作者 ${v}` }; }
  if (kind === "attendee") { const m = v.match(/^(?:att:)?([0-9a-f]{12})$/); if (!m) throw new Error("attendee 要填 att:<12 位十六进制>"); return { who: `a${m[1]}`, label: `参会者 att:${m[1]}` }; }
  if (kind === "guest") {
    const name = v.replace(/[\u0000-\u001f<>]/g, "").trim();
    if (!name || name.length > 80) throw new Error("guest 要填名字（1–80 字）");
    const b = Buffer.from(name, "utf8").toString("base64url");
    if (b.length < 2 || b.length > 120) throw new Error("名字太长");
    return { who: `g${b}`, label: name };
  }
  if (kind === "handle") {
    const h = v.toLowerCase().replace(/^@/, "");
    if (!/^[a-z0-9-]{2,30}$/.test(h)) throw new Error("handle 只能是 2–30 位小写字母、数字和 -");
    if (FORBIDDEN.has(h)) throw new Error(`${h} 不能从这里签`);
    return { who: `h${h}`, label: `@${h}`, handle: h };
  }
  throw new Error("kind 只能是 guest、author、attendee、handle");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const [action] = argv;
  if (action !== "invite") fail("目前只有 invite");
  const kinds = ["guest", "author", "attendee", "handle"], kind = kinds.find((k) => argv.includes(`--${k}`));
  if (!kind) fail("要选一种：--guest / --author / --attendee / --handle");
  const key = process.env.NR_INVITE_KEY; if (!key) fail("缺少 NR_INVITE_KEY（prod-ops 环境的 secret）");
  let w; try { w = inviteWho(kind, argv[argv.indexOf(`--${kind}`) + 1]); } catch (e) { fail(e.message); }
  const who = argv.includes("--fresh") ? `${w.who}.${randomBytes(3).toString("hex").slice(0, 4)}` : w.who;
  const origin = w.handle ? `https://${w.handle}.neu.rip` : "https://www.neu.rip";
  summary(`### ${w.label} 的生产邀请链接\n\n${origin}/i/${signInvite(key, who)}\n\n` +
    `这是**正式环境**：打开的人以这个身份进入，在生产上建自己的 bot。只发给本人，不要贴到公开的地方。` +
    (argv.includes("--fresh") ? "新设备：从头开始。" : "同一个链接再打开是同一个会话；要从头开始，勾选 fresh。"));
}
