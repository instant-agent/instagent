import { createLogger } from "../relink-relay/live/observability.js";
const projectLog = createLogger("instagent-connect", "instagent-connect/relay-notifications.js");
import { vault } from "./access.js";

// a sign-in finished: the card goes into their chat at once, through the relay they came from (prod or the test
// environment: the vault keeps which, from the relay's status calls). No relay bound: nothing, they ask in the chat.
export async function tellRelay(env, owner, provider, lang) {
  try {
    const v = vault(env, owner);
    const m = await v.meta(owner);
    const hook = m.relay === "staging" ? env.HOOK_STAGING : env.HOOK;
    if (!hook) return;
    const text = await v.card(owner, { lang, connected: provider });
    const r = await hook.agendaPush(owner, text);
    projectLog.log("told relay", 15, JSON.stringify({ relay: m.relay || "prod", provider, r: String(r || "").slice(0, 40) }));
  } catch (e) { projectLog.error("tell relay", 16, String(e && e.message || e).slice(0, 200)); }
}

// what polling found (new NeurIPS mail, changed free time) to the relay they came from; its model decides whether to tell them
export async function tellNews(env, owner, relay, news) {
  try {
    const hook = relay === "staging" ? env.HOOK_STAGING : env.HOOK;
    if (!hook || !owner) return;
    const r = await hook.agendaNews(owner, news);
    projectLog.log("told news", 25, JSON.stringify({ relay: relay || "prod", mails: news.mails.length, free: !!news.free, r: String(r || "").slice(0, 40) }));
  } catch (e) { projectLog.error("tell news", 26, String(e && e.message || e).slice(0, 200)); }
}
