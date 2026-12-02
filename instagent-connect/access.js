import { open, token } from "./crypto.js";
import { HOUR } from "./ics.js";

export const CODE_TTL = 24 * HOUR;          // a connect link lasts a day (11-17: 30 minutes ran out before people tapped it)
const ORIGIN = "https://connect.instagent.network";

export const origin = (env) => {
  if (!env.ORIGIN && env.INTERCONTEXT_NETWORK === "off") throw new Error("calendar_origin_not_configured");
  return env.ORIGIN || ORIGIN;
};
export const vault = (env, owner) => env.VAULT.get(env.VAULT.idFromName(String(owner)));

// one-time links carry who and what sealed, never the contact in the clear
// a connect link is short (/c/<12 letters>): the record sits in its own small object; a long link was cut when copied
// (11-17, the user opened one and got "过期了" at once). Sealed codes (OAuth state, older links) still read.
export async function mintCode(env, owner, provider, lang) {
  const id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  await vault(env, `code:${id}`).codePut({ o: owner, p: provider, l: lang || "zh", x: Date.now() + CODE_TTL, n: token(8) });
  return id;
}
export async function readCode(env, code) {
  try {
    if (/^[a-z0-9]{12}$/.test(code)) { const c = await vault(env, `code:${code}`).codeGet(); return c && c.x > Date.now() ? c : null; }
    const c = await open(env, "code", decodeURIComponent(code)); return c && c.x > Date.now() ? c : null;
  } catch { return null; }
}
export async function readFeed(env, t) {
  try { return await open(env, "feed", decodeURIComponent(t)); } catch { return null; }
}
