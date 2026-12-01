#!/usr/bin/env node
// Makes invitation links for www.neu.rip (11-19): one per person, signed with INVITE_KEY (the Worker's secret).
//   node invite.mjs 456327 122953            authors, by their id in the public context library (/pc/person/<id>)
//   node invite.mjs att:eed7e15f2641        an attendee with no paper, by their attendee id (their CV draft)
//   node invite.mjs --guest "Ada Lovelace"   a named participant who is not in the library
//   node invite.mjs --handle yusen           someone with their own address (profiles.js): https://yusen.neu.rip/i/hyusen.<sig>
//   node invite.mjs --test --handle yusen    the same link straight into the test environment: https://yusen.neu.rip/t/<token>;
//                                           a token this browser doesn't hold yet starts fresh, the same one just opens (11-22)
//   node invite.mjs --test --new --handle yusen   a new token for the same person (a send mark signed in): starts fresh
//   node invite.mjs --new-key                prints a new key (put it on the Worker: wrangler secret put INVITE_KEY)
// The key is read from NR_INVITE_KEY, or from ~/.config/instagent/neurip_invite_key. It is never printed.
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

let args = process.argv.slice(2);
const TEST = args.includes("--test"), NEW = args.includes("--new"); args = args.filter((a) => a !== "--test" && a !== "--new");
if (args[0] === "--new-key") { console.log(randomBytes(32).toString("base64url")); process.exit(0); }
let key = process.env.NR_INVITE_KEY || "";
if (!key) { try { key = readFileSync(`${homedir()}/.config/instagent/neurip_invite_key`, "utf8").trim(); } catch { /* none */ } }
if (!key) { console.error("no key: set NR_INVITE_KEY or ~/.config/instagent/neurip_invite_key"); process.exit(1); }
const origin = process.env.NR_ORIGIN || "https://www.neu.rip";
const link = (who0) => { const who = NEW ? `${who0}.${randomBytes(3).toString("hex").slice(0, 4)}` : who0; return `${origin}${TEST ? "/t/" : "/i/"}${who}.${createHmac("sha256", key).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url")}`; };
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--handle") { const h = String(args[++i] || "").toLowerCase(); if (!/^[a-z0-9-]{2,30}$/.test(h)) continue; console.log(`${h}\t${link("h" + h).replace(origin, process.env.NR_ORIGIN || `https://${h}.neu.rip`)}`); continue; }
  if (args[i] === "--guest") { const name = String(args[++i] || "").trim(); if (!name) continue; console.log(`${name}\t${link("g" + Buffer.from(name, "utf8").toString("base64url"))}`); }
  else if (/^\d{1,9}$/.test(args[i])) console.log(`${args[i]}\t${link("p" + args[i])}`);
  // an attendee with no paper, by their attendee id (att:<12 hex>, 11-21)
  else if (/^att:[0-9a-f]{12}$/.test(args[i])) console.log(`${args[i]}\t${link("a" + args[i].slice(4))}`);
  else console.error(`skipped: ${args[i]}`);
}
