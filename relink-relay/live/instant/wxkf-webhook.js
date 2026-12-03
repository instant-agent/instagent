import { receiveOnce } from "./inbound-receipt.js";
import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/wxkf-webhook.js");
// Receive the encrypted provider notification and replay new messages in provider order.
import { wxkfApi, wxkfApp, wxkfAppOfKf, withWxkfApp } from "./wxkf.js";

const wxkfB64 = (s) => Uint8Array.from(atob(String(s || "").replace(/ /g, "+")), (c) => c.charCodeAt(0));
const wxkfXml = (x, tag) => { const m = String(x || "").match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${tag}>`)); return m ? m[1] ?? m[2] ?? "" : ""; };
async function wxkfSig(token, ts, nonce, enc) {
  const d = await crypto.subtle.digest("SHA-1", new TextEncoder().encode([token, ts, nonce, enc].map(String).sort().join("")));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// AES-256-CBC with WeChat's 32-byte PKCS#7 padding: WebCrypto only strips 16-byte padding, so one extra block that
// decrypts to a full 16-byte pad is appended, and WeChat's own padding is removed by hand
async function wxkfDecrypt(env, b64, aeskey = env.WXKF_AESKEY) {
  const raw = wxkfB64(aeskey + "="), iv = raw.slice(0, 16);
  const key = await crypto.subtle.importKey("raw", raw, "AES-CBC", false, ["encrypt", "decrypt"]);
  const ct = wxkfB64(b64);
  const extra = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: ct.slice(-16) }, key, new Uint8Array(16).fill(16))).slice(0, 16);
  const all = new Uint8Array(ct.length + 16); all.set(ct); all.set(extra, ct.length);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, key, all));
  const pad = pt[pt.length - 1], body = pt.slice(0, pt.length - (pad >= 1 && pad <= 32 ? pad : 0));
  const len = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0);
  const msg = new TextDecoder().decode(body.slice(20, 20 + len)), rid = new TextDecoder().decode(body.slice(20 + len));
  if (env.WXKF_CORPID && rid !== env.WXKF_CORPID) throw new Error("wxkf receiveid mismatch");
  return msg;
}

// key: the app whose callback this is (/wxkf/<key>, wxkf.js WXKF_APPS), "" the default one; checked with its own token and key
export async function wxkfWebhook(req, env, ctx, key = "") {
  const app = wxkfApp(env, key);
  if (!app) return new Response("not found", { status: 404 });
  if (!app.token || !app.aeskey) return new Response("wxkf not configured", { status: 503 });
  const u = new URL(req.url), q = u.searchParams, sig = q.get("msg_signature"), ts = q.get("timestamp"), nonce = q.get("nonce");
  if (req.method === "GET") {
    const echo = String(q.get("echostr") || "").replace(/ /g, "+");
    if (!echo || await wxkfSig(app.token, ts, nonce, echo) !== sig) return new Response("bad signature", { status: 401 });
    return new Response(await wxkfDecrypt(env, echo, app.aeskey), { headers: { "content-type": "text/plain" } });
  }
  const enc = wxkfXml(await req.text(), "Encrypt");
  if (!enc || await wxkfSig(app.token, ts, nonce, enc) !== sig) return new Response("bad signature", { status: 401 });
  const x = await wxkfDecrypt(env, enc, app.aeskey);
  if (wxkfXml(x, "Event") === "kf_msg_or_event") {
    const kf = wxkfXml(x, "OpenKfId"), token = wxkfXml(x, "Token");
    // an account another app manages is not this app's to pull (its sync_msg token would not match)
    if (wxkfAppOfKf(env, kf) !== app.key) { projectLog.error("wxkf app mismatch", 0, JSON.stringify({ path: app.key, kf })); return new Response("success"); }
    const pull = env.CONTACT.get(env.CONTACT.idFromName(`wxkf-pull|${kf}`), { locationHint: "enam" });
    // The callback can return promptly once a restart-safe wakeup exists.
    await pull.wxkfWake(kf, token);
    ctx.waitUntil(pull.wxkfDrain().catch(e => projectLog.error("wxkf pull", 39, e)));
  }
  return new Response("success");
}

export class WxkfPull {
  constructor(storage, env, onMessage) {
    this.storage = storage;
    this.env = env;
    this.onMessage = onMessage;
  }
  wake(kf, token) {
    return this.storage.transaction(async tx => {
      const old = await tx.get("wxkf:pull");
      await tx.put("wxkf:pull", { kf, token, hook: old?.hook ?? Date.now(), generation: crypto.randomUUID(), attempts: 0 });
      if (await tx.getAlarm() == null) await tx.setAlarm(Date.now() + 1000);
    });
  }
  drain() {
    if (!this.running) this.running = this.run().finally(() => { this.running = null; });
    return this.running;
  }
  async run() {
    const job = await this.storage.get("wxkf:pull");
    if (!job) return;
    // everything this pull does (sync_msg, the messages it hands on, their replies) is the app of this customer-service account
    return withWxkfApp(wxkfAppOfKf(this.env, job.kf), () => this.runJob(job));
  }
  async runJob(job) {
    let more = true, failed = false;
    try {
      const ck = `wxkf:cursor:${job.kf}`;
      let cursor = await this.storage.get("wxkf:cursor") ?? await this.env.RL.get(ck) ?? "";
      let cutoff = await this.storage.get("wxkf:firstHook");
      if (!cursor && cutoff === undefined) {
        cutoff = job.hook;
        await this.storage.put("wxkf:firstHook", cutoff);
      }
      for (let page = 0; page < 2 && more; page++) {
        const r = await wxkfApi(this.env, "kf/sync_msg", { cursor, token: job.token, limit: 50, voice_format: 0, open_kfid: job.kf });
        for (const [i, m] of (r.msg_list || []).entries()) {
          const next = r.msg_list[i + 1];
          if (m.origin === 3 && m.msgtype === "text" && !m.text?.menu_id && next?.origin === 3 && /^(link|image)$/.test(next.msgtype) && next.external_userid === m.external_userid && (next.send_time || 0) - (m.send_time || 0) <= 3) {
            next._words = String(m.text?.content || "").trim().slice(0, 500);
            continue; // Rebuild the caption from the same page if the attachment needs another try.
          }
          if (cutoff !== undefined && cutoff / 1000 - (m.send_time || 0) > 120) continue;
          await receiveOnce(this.env, m.msgid && `wxkf:msg:${m.msgid}`, 3 * 86400, () => this.onMessage(this.env, m, { sent: (m.send_time || 0) * 1000, hook: job.hook, pulled: Date.now() }));
        }
        more = !!r.has_more;
        if (more && (!r.next_cursor || r.next_cursor === cursor)) throw Error("wxkf cursor did not advance");
        if (r.next_cursor && r.next_cursor !== cursor) {
          cursor = r.next_cursor;
          await this.storage.put("wxkf:cursor", cursor);
          // The old Worker resumes from its last projected cursor on rollback.
          await this.env.RL.put(ck, cursor).catch(e => projectLog.error("wxkf cursor mirror", 0, e));
        }
      }
    } catch (e) {
      failed = true;
      projectLog.error("wxkf pull page", 0, e);
    }
    await this.storage.transaction(async tx => {
      const latest = await tx.get("wxkf:pull");
      if (!latest) return;
      if (latest.generation !== job.generation) { await tx.setAlarm(Date.now() + 100); return; }
      if (!failed && !more) { await tx.delete(["wxkf:pull", "wxkf:firstHook"]); await tx.deleteAlarm(); return; }
      const attempts = failed ? latest.attempts + 1 : 0;
      await tx.put("wxkf:pull", { ...latest, attempts });
      if (attempts < 6) await tx.setAlarm(Date.now() + Math.min(60_000, 1000 * 2 ** attempts));
      else await tx.deleteAlarm(); // Keep the cursor. The next verified notification supplies a fresh token.
    });
  }
}
