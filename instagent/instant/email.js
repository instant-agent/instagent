import { EmailMessage } from "cloudflare:email";
import { hourly } from "../worker-runtime.js";

function qpDecode(t) { return t.replace(/=\r?\n/g, "").replace(/(=[0-9A-F]{2})+/gi, (m) => new TextDecoder().decode(Uint8Array.from(m.split("=").slice(1), (h) => parseInt(h, 16)))); }
function b64Decode(t) { try { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s+/g, "")), (c) => c.charCodeAt(0))); } catch { return ""; } }
function headerWord(v) { return String(v || "").replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, enc, txt) => enc.toUpperCase() === "B" ? b64Decode(txt) : qpDecode(txt.replace(/_/g, " "))); }
function mimeHeaders(head) {
  const h = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) { const i = line.indexOf(":"); if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
  return h;
}
function mimePlain(raw) {
  const i = raw.search(/\r?\n\r?\n/), h = mimeHeaders(i < 0 ? raw : raw.slice(0, i)), body = i < 0 ? "" : raw.slice(i).replace(/^\r?\n\r?\n/, "");
  const ct = h["content-type"] || "text/plain", bm = ct.match(/boundary="?([^";]+)"?/i);
  if (/^multipart\//i.test(ct) && bm) {
    const parts = body.split("--" + bm[1]).slice(1).filter((x) => !/^--/.test(x));
    for (const want of [/^text\/plain/i, /^multipart\//i, /^text\/html/i]) for (const part of parts) {
      const ph = mimeHeaders(part.replace(/^\r?\n/, "").split(/\r?\n\r?\n/)[0]);
      if (want.test(ph["content-type"] || "text/plain")) { const t = mimePlain(part.replace(/^\r?\n/, "")).text; if (t) return { h, text: t }; }
    }
    return { h, text: "" };
  }
  const te = (h["content-transfer-encoding"] || "").toLowerCase();
  let t = te === "base64" ? b64Decode(body) : te === "quoted-printable" ? qpDecode(body) : body;
  if (/^text\/html/i.test(ct)) t = t.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
  return { h, text: t };
}
// the new words only: everything from the quoted earlier message down is dropped
function newWords(t) {
  const lines = String(t || "").split(/\r?\n/), out = [];
  for (const l of lines) {
    if (/^>/.test(l) || /^On .{4,200} wrote:\s*$/.test(l) || /^-{2,}\s*Original Message/i.test(l) || /^在.{2,120}写道[：:]\s*$/.test(l) || /^-- $/.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}
export async function receiveEmail(message, env, { channelTurn, turnText, hex }) {
  const from = String(message.from || "").toLowerCase();
  const raw = await new Response(message.raw).text();
  const { h, text } = mimePlain(raw);
  const words = newWords(text).slice(0, 500) || headerWord(h.subject || "").slice(0, 500);
  if (!words || /^(mailer-daemon|postmaster|no-?reply)@/.test(from) || h["auto-submitted"] && h["auto-submitted"] !== "no") return;
  if (!await hourly(env, `mail:${from}`, 20)) return;
  let contact = await env.RL.get(`email:${from}`);
  if (!contact) { contact = "web-e" + hex(5); await env.RL.put(`email:${from}`, contact); }
  const r = await channelTurn(env, contact, words).catch((e) => ({ parts: [], reply: `${serviceName(env)} could not answer just now (${String(e?.message || e).slice(0, 80)}). Please try again.` }));
  const subj = headerWord(h.subject || serviceName(env));
  const enc = (v) => /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(v)))}?=`;
  const mid = h["message-id"];
  const mime = [`From: ${serviceName(env)} <${message.to}>`, `To: ${message.from}`, `Subject: ${enc(/^re:/i.test(subj) ? subj : "Re: " + subj)}`, ...mid ? [`In-Reply-To: ${mid}`, `References: ${mid}`] : [], `Message-ID: <${crypto.randomUUID()}@${String(message.to).split("@")[1] || "localhost"}>`, `Date: ${(/* @__PURE__ */ new Date()).toUTCString()}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", btoa(String.fromCharCode(...new TextEncoder().encode(turnText(r.parts, r.reply) || "(no reply)"))).replace(/.{76}/g, "$&\r\n")].join("\r\n");
  await observeDelivery("email", () => message.reply(new EmailMessage(message.to, message.from, mime)));
}
import { observeDelivery } from "../observability.js";
import { serviceName } from "../hosts.js";
