// Read the profile link a person submitted to their own draft.
import { logEvent } from "../relink-relay/live/observability.js";
import { SocialError, boundedBytes } from "./social-http.js";
import { profileOf } from "./sites.js";

const API = "https://api.apify.com/v2";
export const APIFY_ACTOR = "harvestapi~linkedin-profile-scraper";
const MODE = "Profile details no email ($4 per 1k)";
const token = (env) => String(env?.APIFY_TOKEN || "").trim();

export function linkedinJoinOn(env, contact) {
  const v = String(env?.LINKEDIN_JOIN || "").trim();
  if (!v || !token(env)) return false;
  if (v === "on") return true;
  const who = String(contact || "").trim().toLowerCase();
  return !!who && v.split(",").map((s) => s.trim().toLowerCase()).includes(who);
}

// the profile address in one form, also the key results are matched by
export function linkedinUrl(raw) {
  const p = profileOf(String(raw || ""));
  if (p?.site !== "linkedin" || p.page) return "";
  try {
    const seg = new URL(p.url).pathname.split("/").filter(Boolean);
    return seg[0] === "in" && seg[1] ? `https://www.linkedin.com/in/${decodeURIComponent(seg[1]).toLowerCase()}/` : "";
  } catch { return ""; }
}

function apiError(reason, extra = {}) { return Object.assign(new SocialError(reason), extra); }

async function call(env, path, init = {}, fetcher = fetch) {
  let res;
  try {
    res = await fetcher(API + path, { ...init, headers: { authorization: `Bearer ${token(env)}`, "content-type": "application/json", ...init.headers }, signal: init.signal || AbortSignal.timeout(30000) });
  } catch { throw apiError("other", { code: "network" }); }
  const bytes = await boundedBytes(res, 16 * 1024 * 1024).catch(() => null);
  let body = null;
  try { body = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null; } catch { body = null; }
  if (res.ok) return body;
  // a token, plan or balance problem stops the reads until someone fixes the account; a rate limit waits
  const code = res.status === 401 ? "unauthorized" : res.status === 402 ? "payment" : res.status === 403 ? "forbidden" : res.status === 429 ? "rate_limited" : res.status >= 500 ? "server" : `http_${res.status}`;
  throw apiError(res.status === 429 ? "rate_limited" : "other", { code, account: [401, 402, 403].includes(res.status) });
}

const lines = (...parts) => parts.filter((x) => typeof x === "string" && x.trim()).join("\n\n");
const str = (v) => typeof v === "string" ? v.trim() : "";
const list = (v) => Array.isArray(v) ? v.filter(Boolean) : [];
const when = (d) => str(d?.text) || [d?.month, d?.year].filter(Boolean).join(" ");

// the address an item answers for: the one it was asked with (a renamed profile comes back under its new address)
export function itemUrl(item) {
  const asked = item?.originalQuery?.url || item?.originalQuery?.query || item?.originalQuery || item?.query?.url || item?.query;
  return linkedinUrl(typeof asked === "string" ? asked : "") || linkedinUrl(item?.linkedinUrl || item?.url || "");
}

// one Apify item → the submitted material: the profile, then experience, education and accomplishments as their own pages
export function apifyResult(item, url) {
  if (!item) return { reason: "other" };
  if (item.error || (item.status && Number(item.status) !== 200 && !item.firstName)) return { reason: Number(item.status) === 404 ? "account_missing" : "other" };
  const name = [item.firstName, item.lastName].filter(Boolean).join(" ").trim();
  const place = str(item.location?.linkedinText || item.location?.parsed?.text);
  const records = [{ kind: "profile", url, text: lines(name, str(item.headline), place ? `Location: ${place}` : "", str(item.about)) }];
  const jobs = list(item.experience).map((e) => lines([str(e.position), str(e.companyName), [when(e.startDate), when(e.endDate) || (e.startDate ? "Present" : "")].filter(Boolean).join(" – ")].filter(Boolean).join(" · "), str(e.description)));
  if (jobs.some((j) => j.trim())) records.push({ kind: "page", url: `${url}#experience`, text: `Experience\n\n${jobs.filter((j) => j.trim()).join("\n\n")}` });
  const schools = list(item.education).map((e) => [str(e.schoolName), [str(e.degree), str(e.fieldOfStudy)].filter(Boolean).join(", "), str(e.period) || [when(e.startDate), when(e.endDate)].filter(Boolean).join(" – ")].filter(Boolean).join(" · "));
  if (schools.some(Boolean)) records.push({ kind: "page", url: `${url}#education`, text: `Education\n\n${schools.filter(Boolean).join("\n")}` });
  const done = [...list(item.publications).map((p) => lines(str(p.title), str(p.publishedAt || p.date?.text), str(p.description))), ...list(item.honorsAndAwards).map((h) => lines(str(h.title), str(h.issuedBy), str(h.issuedAt || h.date?.text)))].filter((x) => x.trim());
  if (done.length) records.push({ kind: "page", url: `${url}#accomplishments`, text: `Publications and honors\n\n${done.join("\n\n")}` });
  const photo = str(typeof item.photo === "string" ? item.photo : item.photo?.url || item.profilePicture?.url);
  return { title: `LinkedIn · ${name || url}`, records: records.filter((r) => r.text.trim()), ...(photo ? { avatar: { src: photo, how: "api", avatar: true } } : {}) };
}

// one person at once, for the Join page (a run of one profile takes about half a minute)
export async function readLinkedInApify(env, raw, { fetcher = fetch } = {}) {
  const url = linkedinUrl(raw);
  if (!url) throw new SocialError("unrecognized");
  const items = await call(env, `/acts/${APIFY_ACTOR}/run-sync-get-dataset-items?timeout=120&clean=true&format=json`,
    { method: "POST", body: JSON.stringify({ profileScraperMode: MODE, queries: [url] }), signal: AbortSignal.timeout(150000) }, fetcher);
  const item = (Array.isArray(items) ? items : []).find((x) => itemUrl(x) === url) || (Array.isArray(items) ? items[0] : null);
  const result = apifyResult(item, url);
  logEvent("linkedin_apify.read", { provider: "linkedin", count: (result.records || []).length, code: result.reason || "ok" });
  if (result.reason) throw new SocialError(result.reason);
  return result;
}
