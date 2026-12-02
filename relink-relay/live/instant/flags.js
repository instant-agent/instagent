// Experiment flags (11-26, AGENTS.md §改动分三类, kind 3): a new approach or quality experiment never runs "on" for the
// whole staging, because staging serves neu.rip's real users. Its flag takes one of three values:
//   "on"    everyone on this environment
//   "sims"  only when the contact, or the person it belongs to, is in QUIET_SENDERS (the test accounts)
//   else    off
// Only the user's "上" moves a flag from "sims" to "on".

export function quietSet(env) {
  return new Set(String(env?.QUIET_SENDERS || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean));
}
// a test account: listed in QUIET_SENDERS, or a handle starting with one of QUIET_PREFIX (11-26, testing: round trips with
// tens to hundreds of sim accounts from a workflow; listing each by name does not scale). The prefix is one no handle made
// from a real name takes ("qa-sim-"); every quiet guard (knocks, notes, search, matching, flags) asks this one function
export function isQuiet(env, h) {
  const x = String(h || "").trim().toLowerCase();
  if (!x) return false;
  if (quietSet(env).has(x)) return true;
  return String(env?.QUIET_PREFIX || "").toLowerCase().split(",").map((p) => p.trim()).filter((p) => p.length >= 4).some((p) => x.startsWith(p));
}

// owner: the person the contact belongs to, a handle or a function giving one (asked only for "sims", once)
export async function flagOn(env, name, contact, owner) {
  const enabled = await evaluateFlag(env, name, contact, owner);
  const value = String(env?.[name] || "").trim().toLowerCase();
  const variant = value === "on" || value === "sims" ? value : "off";
  logEvent("feature.evaluated", { flag: name, enabled, variant, provider: "environment", reason: enabled ? variant === "on" ? "all_accounts" : "test_account" : "not_enabled" });
  return enabled;
}
async function evaluateFlag(env, name, contact, owner) {
  const v = String(env?.[name] || "").trim().toLowerCase();
  if (v === "on") return true;
  if (v !== "sims") return false;
  if (!quietSet(env).size && !String(env?.QUIET_PREFIX || "").trim()) return false;
  if (contact && isQuiet(env, contact)) return true;
  const who = typeof owner === "function" ? await Promise.resolve().then(owner).catch(() => null) : owner;
  return !!who && isQuiet(env, who);
}
import { logEvent } from "../observability.js";
