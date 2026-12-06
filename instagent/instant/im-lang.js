// A chat app's own language for the person (on every app, the system language and their own words decide the reply language).
// Their own words decide first (langOfText / zhOf in index.js); when they do not (a bare "hi", a sticker, a button), the
// thread's "lang" (setLang, from im.lang on every inbound message) does, through the same readerOf → region path that
// Loop's phone language and area code use. Never Chinese just because the app sits in a Chinese tenant.
// What each app actually gives (checked against their docs):
// - Feishu: no locale field in im.message.receive_v1, card.action.trigger or the contact API's user; the message's
//   user_agent string carries "LarkLocale/<xx_XX>", sent only when the app has im:user_agent:read.
// - DingTalk: no language field in the robot message payload; nothing is set, so their words and then English decide.
// a client locale ("zh_CN", "en-US", "zh_TW") as the thread's lang, the values optinLang gives
export function clientLang(raw) {
  const t = String(raw || "").trim().toLowerCase().replace(/_/g, "-");
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8}){0,3}$/.test(t)) return null;
  if (!/^zh\b/.test(t)) return "en";
  if (/-hant\b|-hk\b|-mo\b|-tw\b/.test(t)) return /-tw\b/.test(t) ? "zh-Hant-TW" : /-mo\b/.test(t) ? "zh-Hant-MO" : "zh-Hant-HK";
  return "zh-Hans-CN";
}
// Feishu: the locale in the message's user agent ("… LarkLocale/en_US …"), when the app may read it
export function feishuLang(msg) {
  const m = String(msg?.user_agent || "").match(/LarkLocale\/([A-Za-z]{2,3}(?:[_-][A-Za-z0-9]{2,8})?)/);
  return m ? clientLang(m[1]) : null;
}
