import { createLogger } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/scheduled.js");
import { doStub } from "./worker-runtime.js";
import { dingtalkApp, dingtalkAppKeys } from "./instant/dingtalk.js";

export async function runScheduled(ev, env, ctx) {
  const staging = env.RELAY_ENV === "staging";
  if (env.DINGTALK_APP_KEY && env.DINGTALK_APP_SECRET && !env.STAGING && !staging) ctx.waitUntil(doStub(env.CONTACT, "_dingtalk_link").dingtalkStart().catch((e) => projectLog.error("dingtalk link", 22, e)));
  // each other DingTalk app's own connection (instant/dingtalk.js DINGTALK_APPS), held by production only: two connections
  // of one app would split its messages between them
  if (!staging) for (const key of dingtalkAppKeys(env)) {
    const app = dingtalkApp(env, key);
    if (app?.id && app.secret) ctx.waitUntil(doStub(env.CONTACT, `_dingtalk_link:${key}`).dingtalkStart(key).catch((e) => projectLog.error("dingtalk link", 23, key, e)));
  }
}
