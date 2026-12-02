import { createLogger } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/scheduled.js");
import { doStub } from "./worker-runtime.js";
import { retryPeopleVectorMoves } from "./network/people-index.js";
import { dirFtsRebuild } from "./network/find-stack.js";
import { dingtalkApp, dingtalkAppKeys } from "./instant/dingtalk.js";

// Production runs every minute and staging every five minutes. Talk cards and IM links are production-only.
export async function runScheduled(ev, env, ctx, { talkCron, tgCron, bcastCron, peopleJoinCron, gatherStackCron }) {
  const staging = env.RELAY_ENV === "staging";
  if (env.INTERCONTEXT_NETWORK !== "off") {
  if (env.PEOPLE_DB && env.PEOPLE_VEC) ctx.waitUntil(retryPeopleVectorMoves(env).catch((e) => projectLog.error("people vector moves", 9, e)));
  // open gatherings whose words changed: their people by the retrieval stack (gatherStackCron, GATHER_STACK)
  if (gatherStackCron) ctx.waitUntil(gatherStackCron(env).catch((e) => projectLog.error("gather stack", 10, e)));
  // people who joined since the last tick: extracted and written into the people index (peopleJoinCron)
  if (env.PEOPLE_DB && env.PEOPLE_VEC && peopleJoinCron) ctx.waitUntil(peopleJoinCron(env).catch((e) => projectLog.error("people joins", 10, e)));
  // the directory's words for the find stack's keyword recall, rebuilt once an hour (find-stack.js)
  if (env.PEOPLE_DB && new Date(ev.scheduledTime || Date.now()).getUTCMinutes() < (staging ? 5 : 1)) ctx.waitUntil(dirFtsRebuild(env).catch((e) => projectLog.error("dir fts", 11, e)));
  if (!staging) ctx.waitUntil(talkCron(env).catch((e) => projectLog.error("talk cron", 10, e)));
  // transcripts asked for before they were up, sent once their file is (tgSendWaiting), every TG_EVERY minutes
  if (!staging && new Date(ev.scheduledTime || Date.now()).getUTCMinutes() % Math.max(1, Math.round(+env.TG_EVERY || 5)) === 0) ctx.waitUntil(tgCron(env).catch((e) => projectLog.error("tg cron", 12, e)));
  // the operator's broadcasts waiting (broadcast.js): BCAST_BATCH a minute
  ctx.waitUntil(bcastCron(env).catch((e) => projectLog.error("broadcast cron", 14, e)));
  // the matching job for the nodes in MATCH_CRON, every MATCH_EVERY minutes (15), MATCH_BATCH members a run (24), as
  // a queued run in its object's alarm (a node with a run still waiting gets no second one)
  const every = Math.max(1, Math.round(+env.MATCH_EVERY || 15));
  // MATCH_GAP: every minute the cron asks, and a run starts only after something new (matchCron), at most every
  // MATCH_GAP minutes, and every MATCH_BEAT minutes all the same
  if (env.MATCH_CRON && env.MATCH_GAP) for (const node of String(env.MATCH_CRON).split(",").map((x) => x.trim()).filter(Boolean)) ctx.waitUntil(doStub(env.CONTACT, "_match").matchCron({ node, batch: Math.max(1, +env.MATCH_BATCH || 24), gap: Math.max(1, +env.MATCH_GAP || 2), beat: Math.max(5, +env.MATCH_BEAT || 60) }).catch((e) => projectLog.error("match", 20, e)));
  else if (env.MATCH_CRON && new Date(ev.scheduledTime || Date.now()).getUTCMinutes() % every === 0) for (const node of String(env.MATCH_CRON).split(",").map((x) => x.trim()).filter(Boolean)) ctx.waitUntil(doStub(env.CONTACT, "_match").matchStart({ node, cron: true, batch: Math.max(1, +env.MATCH_BATCH || 24) }).catch((e) => projectLog.error("match", 21, e)));
  }
  if (env.DINGTALK_APP_KEY && env.DINGTALK_APP_SECRET && !env.STAGING && !staging) ctx.waitUntil(doStub(env.CONTACT, "_dingtalk_link").dingtalkStart().catch((e) => projectLog.error("dingtalk link", 22, e)));
  // each other DingTalk app's own connection (instant/dingtalk.js DINGTALK_APPS), held by production only: two connections
  // of one app would split its messages between them
  if (!staging) for (const key of dingtalkAppKeys(env)) {
    const app = dingtalkApp(env, key);
    if (app?.id && app.secret) ctx.waitUntil(doStub(env.CONTACT, `_dingtalk_link:${key}`).dingtalkStart(key).catch((e) => projectLog.error("dingtalk link", 23, key, e)));
  }
}
