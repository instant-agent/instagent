import { createLogger } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/scheduled.js");
import { doStub } from "./worker-runtime.js";
import { dingtalkApp, dingtalkAppKeys } from "./instant/dingtalk.js";

// The cron keeps each configured DingTalk app connected over its Stream long connection.
export async function runScheduled(ev, env, ctx) {
  if (((env.DINGTALK_APP_KEY && env.DINGTALK_APP_SECRET))) ctx.waitUntil(doStub(env.CONTACT, "_dingtalk_link").dingtalkStart().catch((e) => projectLog.error("dingtalk link", 22, e)));
  // each additional DingTalk app (instant/dingtalk.js DINGTALK_APPS) holds its own connection
  for (const key of dingtalkAppKeys(env)) {
    const app = dingtalkApp(env, key);
    if (app?.id && app.secret) ctx.waitUntil(doStub(env.CONTACT, `_dingtalk_link:${key}`).dingtalkStart(key).catch((e) => projectLog.error("dingtalk link", 23, key, e)));
  }
}
