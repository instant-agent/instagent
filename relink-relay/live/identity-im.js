import { failureStep, logEvent, observeDelivery } from "./observability.js";
import { handlesLoad, showText, imHide } from "./handles.js";
// Binding commands are handled before queue/history/model routing. Inputs here are
// produced only by authenticated channel adapters, never by a public request body.
export const registry = (env) => env.IDENTITY.get(env.IDENTITY.idFromName("registry-v1"));

export async function secretEqual(a, b) {
  if (!a || !b) return false;
  const hash = async (v) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(v))));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function imIdentity(provider, scope, subject, contact) {
  if (!["feishu", "wecom", "wxkf", "dingtalk", "imessage", "whatsapp"].includes(provider) || !scope || !subject || !contact) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([provider, scope, subject])));
  const id = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const names = { feishu: "飞书", wecom: "企业微信", wxkf: "微信客服", dingtalk: "钉钉", imessage: "iMessage", whatsapp: "WhatsApp" };
  return { id: `im:${provider}:${id}`, provider, contact: contact.toLowerCase(), label: `${names[provider]}账号 · ${String(subject).slice(-4)}` };
}

export function bindingCommand(text) {
  const s = String(text || "").trim();
  if (/^(?:绑定已有\s*bot|绑定\s*bot|\/bind|bind existing bot)$/i.test(s)) return { op: "begin" };
  if (/^(?:绑定状态|binding status)$/i.test(s)) return { op: "status" };
  if (/^(?:已绑定入口|查看绑定|\/bindings|list bindings)$/i.test(s)) return { op: "list" };
  const code = "(B[A-HJ-NP-Z2-9]{10})";
  const confirm = s.match(new RegExp(`^(?:确认绑定|confirm bind)\\s*[:：]?\\s*${code}$`, "i"));
  if (confirm) return { op: "confirm", code: confirm[1].toUpperCase() };
  const preview = s.match(new RegExp(`^(?:(?:绑定入口|bind)\\s*[:：]?\\s*)?${code}$`, "i"));
  if (preview) return { op: "preview", code: preview[1].toUpperCase() };
  const unlink = s.match(/^(?:解绑入口|unlink binding)\s+(im:[a-z]+:[a-f0-9]{64}|web:[a-z0-9:_-]+)$/i);
  if (unlink) return { op: "unlink", id: unlink[1] };
  // Mistyped binding commands/codes must not become model input.
  if (/^(?:绑定入口|确认绑定|解绑入口|bind\s+B|confirm bind|unlink binding)/i.test(s) || /B[A-HJ-NP-Z2-9]{10}/i.test(s) || /^B[A-Z2-9]{6,16}$/i.test(s)) return { op: "help" };
  return null;
}

export function imBindingHelp(zh) {
  return zh
    ? "如果你是在网页上建的 bot，请用原来的浏览器回到网页。如果有 iMessage 或 WhatsApp 按钮，选你要用的渠道，再原样发送预填消息。\n\n如果这个聊天还没绑定，也可以手动绑定。发送「/bind」获取绑定码，再回已绑定的原入口核对并确认。原入口也是聊天时，先发送「bind」加上绑定码，核对后再发送「confirm bind」加上绑定码。"
    : "If you set up your bot on the web, return to that page in the original browser. If it has an iMessage or WhatsApp button, choose your app and send the prefilled message as written.\n\nIf this chat isn't linked yet, you can also link it manually. Send “bind existing bot” here to get a code, then return to your original linked entry to review and confirm. If that entry is also a chat, send “bind” followed by the code there, review the request, then send “confirm bind” followed by the code.";
}

export async function legacyOwner(env, contact) {
  const c = String(contact || "").trim().toLowerCase();
  if (c.startsWith("web-") || c.includes("@")) return await env.RL.get(`owner:${c}`);
  const d = c.replace(/\D/g, "");
  // The old suffix index can collide across country codes. It is insufficient
  // evidence for granting a new channel ownership of the bot.
  return d.length >= 10 && d.length <= 15 ? await env.RL.get(`owner-exact:+${d}`) : null;
}

export async function ensureImIdentity(env, identity, legacyContact = identity?.contact) {
  if (!env.IDENTITY || !identity) return null;
  const r = await registry(env).call("resolve", { identity });
  if (!r.ok) return null;
  if (!r.principal.handle) {
    const handle = await legacyOwner(env, legacyContact);
    if (handle) {
      const imported = await registry(env).call("importOwner", { identity, handle });
      if (imported.ok) return imported.principal;
    }
  }
  return r.principal;
}

// each line in the language the command was typed in (11-29, the user: never Chinese and English mixed): the English
// commands (/bind, bind existing bot, confirm bind …) get English, the Chinese ones Chinese
const ERRORS = {
  owner_required: ["这个入口还没有可验证的 bot 归属。请使用已绑定入口确认；若原先在网页录入，可回原浏览器恢复凭证。", "This chat is not tied to a bot yet in a way we can check. Confirm from a chat that is already bound; if you set up on the web, go back to that browser to restore it."],
  already_bound: ["这个入口已经绑定 bot，无需重复绑定。", "This chat is already bound to a bot; nothing more to do."],
  revoked: ["这个入口已解除绑定。请生成新绑定码，在其他已绑定入口确认。", "This chat was unbound. Make a new binding code and confirm it from another bound chat."],
  code_invalid: ["绑定码不正确或已失效，请检查或在新入口重新生成。", "That binding code is wrong or no longer valid. Check it, or make a new one in the new chat."],
  code_expired: ["绑定码已过期，请在新入口重新生成。", "That binding code has expired. Make a new one in the new chat."],
  preview_required: ["请先发送「绑定入口 加上绑定码」，查看将要绑定的入口。", "First send \"bind\" followed by the code, to see which chat will be bound."],
  approved_by_other: ["这次绑定正在由另一个入口确认，请在原确认入口继续。", "Another chat is confirming this binding; carry on there."],
  binding_conflict: ["这个入口已属于另一个 bot，不能直接覆盖或合并。", "This chat belongs to another bot; it cannot be taken over or merged."],
  rate_limited: ["操作次数过多，请稍后再试。", "Too many tries; please try again later."],
  last_binding: ["这是最后一个可用入口，请先绑定另一个入口再解除。", "This is your last bound chat. Bind another one before unbinding this."],
  bot_retired: ["这个 bot 已删除，原入口不能恢复其归属。请使用新的用户名创建 bot。", "That bot was deleted, so this chat cannot get it back. Create a bot with a new username."],
  not_found: ["没有找到这个已绑定入口。", "No such bound chat."],
};

export async function bindingReadsZh(text, threadZh = null) {
  const typed = String(text || "").trim();
  const neutral = /^\/[a-z]+$/i.test(typed) || /^B[A-HJ-NP-Z2-9]{10}$/i.test(typed);
  return neutral ? !!(threadZh && await Promise.resolve().then(threadZh).catch(() => false)) : /[㐀-鿿]/.test(typed);
}

export function bindingPage(env) {
  if (env.INTERCONTEXT_NETWORK !== "off") return "https://aie.and.bot/bind/";
  try {
    const url = new URL("/bind/", env.SELF_ORIGIN);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* a relative route is available without a configured origin */ }
  return "/bind/";
}

const EN_CHANNEL = { feishu: "Feishu", wecom: "WeCom", wxkf: "WeChat", dingtalk: "DingTalk", imessage: "iMessage", whatsapp: "WhatsApp", web: "Web browser" };
function englishBindingLabel(entry) {
  const label = String(entry.label || "");
  if (label && !/[㐀-鿿]/.test(label)) return label;
  const channel = EN_CHANNEL[entry.provider] || "Chat";
  const suffix = label.match(/ · ([A-Za-z0-9_-]{1,4})$/)?.[1];
  return suffix ? `${channel} · ${suffix}` : channel;
}

export async function handleImBinding(env, identity, text, legacyContact = identity?.contact, threadZh = null) {
  const command = bindingCommand(text);
  if (!command) return null;
  const en = env.INTERCONTEXT_NETWORK === "off" && !await bindingReadsZh(text, threadZh);
  const L = (zh, e) => (en ? e : zh);
  if (!env.IDENTITY) return L("绑定功能暂未配置，请稍后再试。", "Binding is not set up yet; please try again later.");
  if (!identity) return L("请在已验证的私聊入口操作绑定；群聊和未验证入口不能授权。", "Bind from a verified one-to-one chat; group chats and unverified chats cannot authorise it.");
  const principal = await ensureImIdentity(env, identity, legacyContact);
  if (!principal) return L("暂时无法验证这个入口，请稍后再试。", "This chat cannot be verified right now; please try again later.");
  if (command.op === "help") return L("新入口发送「绑定已有 bot」获取绑定码；原入口发送「绑定入口 绑定码」，查看后发送「确认绑定 绑定码」。", "In the new chat send \"bind existing bot\" to get a code; in your original chat send \"bind <code>\", check it, then send \"confirm bind <code>\".");
  const r = await registry(env).call(command.op, { identity, ...(command.code ? { code: command.code } : {}), ...(command.id ? { id: command.id } : {}), rateKey: identity.id });
  if (!r.ok) return `${(ERRORS[r.error] || ["这次绑定没有完成，请稍后重试。", "The binding did not go through; please try again later."])[en ? 1 : 0]}${r.handle ? (en ? ` (@${r.handle})` : `（@${r.handle}）`) : ""}`;
  if (command.op === "begin") return L(`绑定码：${r.code}\n5 分钟内，回到你已录入并建好 bot 的原入口，发送「绑定入口 ${r.code}」。确认后，这个入口就能使用同一个 bot。\n请只在你自己发起绑定时操作，不要把绑定码转给别人。`, `Binding code: ${r.code}\nWithin 5 minutes, go back to the chat where you set up your bot and send "bind ${r.code}". Once confirmed, this chat uses the same bot.\nOnly do this when you started the binding yourself, and never pass the code on.`);
  if (command.op === "preview") return L(`准备将「${r.target.label}」绑定到你的 @${r.handle}，作为本人使用已有 bot 和资料。\n如果这个新入口是你本人正在使用的，发送「确认绑定 ${r.code}」。不是你发起的，请不要确认。`, `About to bind "${englishBindingLabel(r.target)}" to your @${r.handle}, to use your bot and material as yourself.\nIf that new chat is yours, send "confirm bind ${r.code}". If you did not start this, do not confirm.`);
  if (command.op === "confirm") return L(`已绑定到 @${r.handle}。回到新入口发送「绑定状态」即可查看。`, `Bound to @${r.handle}. Send "binding status" in the new chat to see it.`);
  if (command.op === "status") return r.principal.handle ? L(`这个入口已绑定 @${r.principal.handle}。`, `This chat is bound to @${r.principal.handle}.`) : r.pending?.state === "pending" || r.pending?.state === "awaiting_confirmation" ? L("正在等待原入口确认绑定。", "Waiting for your original chat to confirm.") : L("这个入口尚未绑定 bot，发送「绑定已有 bot」获取绑定码。", "This chat is not bound to a bot yet; send \"bind existing bot\" to get a code.");
  if (command.op === "list") return r.bindings.length ? (en ? `Bound chats:\n${r.bindings.map((x) => `${englishBindingLabel(x)}${x.current ? " (this chat)" : ""}\nTo unbind: unlink binding ${x.id}`).join("\n\n")}\nYou can also manage them at ${bindingPage(env)} in a bound browser.` : `已绑定入口：\n${r.bindings.map((x) => `${x.label}${x.current ? "（当前入口）" : ""}\n解除命令：解绑入口 ${x.id}`).join("\n\n")}\n也可在已绑定的网页打开 ${bindingPage(env)} 管理。`) : L("没有可查看的已绑定入口。", "No bound chats to show.");
  return L("已解除这个入口的绑定。其他入口仍可使用原 bot。", "This chat is unbound. Your other chats still use the bot.");
}

// what went out with pictures, handed to index.js (loopKeep) so a message Loop later reports failed can be sent again
// (11-10); text alone is not handed over, since it may hold a one-time binding code
let loopSent = null;
export function onLoopSent(f) { loopSent = f; }

// media (11-03): pictures sent with it (Loop attachments, URLs), for a match card's person cards
export async function sendLoopBinding(env, contact, text, channel, media) {
  return observeDelivery("loop", async () => {
    if (!env.LOOP_API_KEY) {
      logEvent('loop.send.failed', { step: 'configuration', reason: 'missing_api_key' }, 'error');
      throw new Error("binding delivery unavailable");
    }
    // a renamed bot is written by the name it goes by now (handles.js)
    await failureStep("loop.send.failed", "load_handles", () => handlesLoad(env));
    text = imHide(showText(text));
    const body = { contact, ...(text ? { text } : {}), ...(media?.length ? { attachments: media.slice(0, 10) } : {}), ...(["imessage", "sms", "rcs", "whatsapp"].includes(channel) ? { channel } : {}), ...(env.LOOP_SENDER ? { sender: env.LOOP_SENDER } : {}) };
    const response = await failureStep("loop.send.failed", "provider_request", () => fetch("https://a.loopmessage.com/api/v1/message/send/", {
      method: "POST", headers: { Authorization: env.LOOP_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }));
    // Do not log response bodies: providers may echo the one-time binding code.
    if (!response.ok) {
      logEvent('loop.send.failed', { step: 'provider_response', reason: 'http_error', status: response.status }, 'error');
      throw new Error(`binding delivery status ${response.status}`);
    }
    // the message id, so a reply on it can be told apart (index.js connDeliver); the body itself is not logged
    let j;
    try {
      j = await response.json();
    } catch {
      logEvent('loop.send.unconfirmed', { step: 'provider_response', reason: 'unreadable_receipt', status: response.status }, 'warn');
      return null;
    }
    const id = j && typeof j.message_id === "string" ? j.message_id : null;
    if (!id) logEvent('loop.send.unconfirmed', { step: 'provider_response', reason: 'missing_receipt', status: response.status }, 'warn');
    if (id && media?.length && loopSent) await failureStep('loop.send.failed', 'save_receipt', () => loopSent(env, id, body));
    return id;
  });
}
