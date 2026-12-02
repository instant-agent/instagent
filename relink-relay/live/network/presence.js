import { withTimeout } from "../model-client.js";

export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
// Today's people first (11-06, the user: "今天早上进来了很多用户，为什么匹配数那么少？…尽量推今天早上活跃的用户，而不是昨天活跃的
// 用户，因为很多人今天没有再参会了"): someone is here today when they wrote within ALIVE_MS (10 h: at 09:00 the evening
// before still counts, yesterday afternoon no longer). Cards: no SHOW cap for them (plan: "没有任何上限"), and whoever
// is not here waits until they write (shown:<h> had counted 8 for good, so whoever had 8 on 11-05 got nothing on 11-06
// and 529 cards queued behind 55 people; shown:<h>:<day> now, only for 看更多). Among the best-fitting candidates and
// among cards waiting, those whose others are here today go first. When each one last wrote: deps.lastSaid, kept
// ALIVE_TTL in memory per deps
export const shownKey = (h, now = Date.now()) => `shown:${h}:${today(now)}`;
export const ALIVE_TTL = 5 * 6e4, ALIVE_MS = 10 * 36e5;
const ALIVES = new WeakMap();
export async function aliveOf(deps, hs, now = Date.now()) {
  const out = new Map();
  if (!deps?.lastSaid) return out;
  const key = deps.aliveKey || deps.lastSaid;
  if (!ALIVES.has(key)) ALIVES.set(key, new Map());
  const ALIVE = ALIVES.get(key);
  const need = [...new Set(hs)].filter((h) => { const c = ALIVE.get(h); if (c && now - c.t < ALIVE_TTL) { out.set(h, c.at); return false; } return true; });
  await pool(need, 16, async (h) => {
    const at = +(await withTimeout(deps.lastSaid(h), 5e3, "lastSaid").catch(() => 0)) || 0;
    ALIVE.set(h, { at, t: now }); out.set(h, at);
  });
  if (ALIVE.size > 3000) for (const k of [...ALIVE.keys()].slice(0, 1000)) ALIVE.delete(k);
  return out;
}
export const aliveToday = (at, now = Date.now()) => !!at && now - at < ALIVE_MS;
// who can get a message now (11-06, the user: "先推给现在收得到的人"; the 14:58 check: 48 of the last 20 minutes' 59 readers
// of new cards were held, a WeChat 客服 quota used up or a web page waiting for its next visit): their chat is an IM one
// (Feishu, iMessage, WhatsApp, DingTalk) or WeChat 客服 with quota left (deps.canGet); kept ALIVE_TTL in memory per deps
const REACHES = new WeakMap();
// someone waiting on WAIT_REPLIES or more answers to their own requests gets no new cards until some come (11-06, the
// user: "别再给发出很多请求的人更多推荐，先等回复"); deps.waitingOn(h) -> how many, kept ALIVE_TTL in memory per deps
export const WAIT_REPLIES = 5;
const WAITS = new WeakMap();
export async function waitingOf(deps, hs, now = Date.now()) {
  const out = new Map();
  if (!deps?.waitingOn) return out;
  const key = deps.aliveKey || deps.waitingOn;
  if (!WAITS.has(key)) WAITS.set(key, new Map());
  const W = WAITS.get(key);
  const need = [...new Set(hs)].filter((h) => { const c = W.get(h); if (c && now - c.t < ALIVE_TTL) { out.set(h, c.n); return false; } return true; });
  await pool(need, 16, async (h) => {
    const n = +(await withTimeout(deps.waitingOn(h), 5e3, "waitingOn").catch(() => 0)) || 0;
    W.set(h, { n, t: now }); out.set(h, n);
  });
  if (W.size > 3000) for (const k of [...W.keys()].slice(0, 1000)) W.delete(k);
  return out;
}
export async function reachNowOf(deps, hs, now = Date.now()) {
  const out = new Map();
  if (!deps?.canGet) return out;
  const key = deps.aliveKey || deps.canGet;
  if (!REACHES.has(key)) REACHES.set(key, new Map());
  const R = REACHES.get(key);
  const need = [...new Set(hs)].filter((h) => { const c = R.get(h); if (c && now - c.t < ALIVE_TTL) { out.set(h, c.ok); return false; } return true; });
  await pool(need, 16, async (h) => {
    const ok = !!(await withTimeout(deps.canGet(h), 5e3, "canGet").catch(() => false));
    R.set(h, { ok, t: now }); out.set(h, ok);
  });
  if (R.size > 3000) for (const k of [...R.keys()].slice(0, 1000)) R.delete(k);
  return out;
}
// the order among a member's best candidates (11-06, the user: "优先推今天进来的人和活跃的人，哪怕契合度相对低一点。还是要看这两个的综合
// 打分，今天进来的人占比会更高"): fit, plus FRESH.JOIN for someone who joined today and FRESH.ACTIVE for someone who wrote
// within ALIVE_MS, over the best FRESH.WITHIN x n by fit (so nobody unrelated comes up for being new)
export const FRESH = { JOIN: 0.15, ACTIVE: 0.08, REACH: 0.12, WITHIN: 3 };
// Today's pool (11-06 ~14:20, the user: "要不然我们重新做一个 rerank…当前活跃的、对方已经同意的，赶紧推。我现在所有的目标是双边的联系太少
// 了"; "已经不活跃的，昨天的都先拿掉，从这个推荐池子里。包括抑制的人，全部拿掉。或者你就新建一个池子，专门推这个，昨天那个大池子先暂停"):
// with MATCH_POOL "today" (the default; "all" brings back the big pool) only people here today are matched or suggested:
// who wrote within ALIVE_MS or joined today (member since today). The quiet, presets and those who have not written today
// (a WeChat quota used up, gone home) are out. In it, a card someone already said yes to goes first (yesFirst)
export const todayPool = (env) => String(env?.MATCH_POOL || "today") !== "all";
export async function hereOf(deps, hs, sinceOf, now = Date.now()) {
  const alive = await aliveOf(deps, hs, now), day = today(now);
  return new Set(hs.filter((h) => sinceOf(h) === day || aliveToday(alive.get(h), now)));
}
// and FRESH.REACH for someone who can get it now (reachNowOf)
// how recently someone wrote, as a share of FRESH.ACTIVE (11-09, the user: "这个pool其实你就是写个打分排序，只要相对近期活跃
// 其实就在池子吧"): whole just now, half a day later, a quarter two days later; never written, nothing
export const RECENT_HALF = 864e5;
export const recentOf = (at, now = Date.now()) => (at ? 0.5 ** (Math.max(0, now - at) / RECENT_HALF) : 0);
export function freshOrder(xs, n, joinedToday, alive, now = Date.now(), reach = null) {
  const top = xs.slice(0, FRESH.WITHIN * n).map((x) => ({ ...x, f: (x.s || 0) + (joinedToday(x.h) ? FRESH.JOIN : 0) + FRESH.ACTIVE * recentOf(alive.get(x.h), now) + (reach?.get(x.h) ? FRESH.REACH : 0) }));
  return [...top.sort((a, b) => b.f - a.f), ...xs.slice(FRESH.WITHIN * n)];
}
// the order cards waiting for h go out in: someone on it said yes, then all the others are here today, then some are,
// then the oldest; xs [{p, yes, at}], alive Map h -> last written
// (11-06) after a yes, the cards whose others can all get a message now (reach), then here today
export function waitOrder(xs, h, alive, now = Date.now(), reach = null) {
  const up = (p) => { const o = (p?.members || []).filter((x) => x !== h); const n = o.filter((x) => aliveToday(alive.get(x), now)).length; return !o.length ? 0 : n === o.length ? 2 : n ? 1 : 0; };
  const rn = (p) => { const o = (p?.members || []).filter((x) => x !== h); return !!reach && !!o.length && o.every((x) => reach.get(x)); };
  return xs.map((x) => ({ ...x, up: up(x.p), rn: rn(x.p) })).sort((a, b) => (+!!b.yes - +!!a.yes) || (+b.rn - +a.rn) || (b.up - a.up) || ((a.at || 0) - (b.at || 0)));
}
// at most n at a time (24 members' judgements at once overran the upstream)
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
