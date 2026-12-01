// LinkedIn data vendors side by side (11-30, the user: "先再测别家", "继续看下别家是否还能支持更好的结果"): the same list
// of LinkedIn /in/ addresses through one vendor, each answer put in one shape, and one summary to compare them by.
// Records stay in out/ (gitignored); the summary prints counts only, no names.
//
//   node linkedin-probe.mjs --provider brightdata|apify|enrichlayer --file urls.txt [--limit 50] [--dry-run]
//   node linkedin-probe.mjs --provider brightdata --snapshot sd_…      (a Bright Data snapshot already triggered)
//   node linkedin-probe.mjs --summarize out/<provider>-<id>.json      (summary of a saved run)
//
// Keys: BRIGHTDATA_API_KEY / APIFY_TOKEN / ENRICHLAYER_API_KEY, or ~/.config/intercontext/<provider>-key (600).
// Which addresses go to a vendor is the user's call: public figures first, members only on their go.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const FIELDS = ["name", "headline", "about", "about_full", "current_company", "experience", "experience_detail", "education", "posts", "avatar"];

export function linkedInUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    const seg = u.pathname.split("/").filter(Boolean);
    if (!/(^|\.)linkedin\.com$/.test(u.hostname) || seg[0] !== "in" || !seg[1]) return "";
    return `https://www.linkedin.com/in/${decodeURIComponent(seg[1]).toLowerCase()}/`;
  } catch { return ""; }
}

const str = (v) => typeof v === "string" ? v.trim() : "";
const list = (v) => Array.isArray(v) ? v.filter(Boolean) : [];
const truncated = (s) => /(?:…|\.\.\.)\s*$/.test(s) || /\bsee more\s*$/i.test(s);

// one vendor answer → { url, error?, name, headline, about, current_company, experience: [{title, company, description}],
// education: [...], posts: [{text, date}], avatar, default_avatar }
export const normalize = {
  brightdata(r) {
    const url = linkedInUrl(r.input?.url || r.input_url || r.url);
    if (r.error || r.error_code) return { url, error: String(r.error_code || "error") };
    return {
      url, name: str(r.name), headline: str(r.position), about: str(r.about),
      current_company: str(r.current_company_name || r.current_company?.name),
      experience: list(r.experience).map((e) => ({ title: str(e.title), company: str(e.company), description: str(e.description) })),
      education: list(r.education || r.educations_details),
      posts: list(r.posts).map((p) => ({ text: str(p.title), date: str(p.created_at) })),
      avatar: str(r.avatar), default_avatar: !!r.default_avatar,
    };
  },
  apify(r) {
    const asked = r.originalQuery?.url || r.originalQuery?.query || r.originalQuery || r.liUrl || r.query?.url || r.query;
    // the address it was asked for first: a renamed profile comes back under its new address (11-30: 10 of 144)
    const url = linkedInUrl((typeof asked === "string" ? asked : "") || r.linkedinUrl || r.url);
    // a profile it could not get: {status: 404, error, originalQuery, liUrl}
    if (r.error || (r.status && r.status !== 200 && !r.firstName)) return { url, error: Number(r.status) === 404 ? "not_found" : String(r.status || "error") };
    const current = list(r.currentPosition)[0] || {};
    return {
      url, name: [r.firstName, r.lastName].filter(Boolean).join(" ").trim(), headline: str(r.headline), about: str(r.about),
      current_company: str(current.companyName),
      experience: list(r.experience).map((e) => ({ title: str(e.position), company: str(e.companyName), description: str(e.description) })),
      education: list(r.education), posts: [],
      avatar: str(typeof r.photo === "string" ? r.photo : r.photo?.url), default_avatar: false,
    };
  },
  enrichlayer(r) {
    const url = linkedInUrl(r.__input || r.public_identifier && `https://www.linkedin.com/in/${r.public_identifier}/`);
    if (r.__error) return { url, error: String(r.__error) };
    const now = list(r.experiences).find((e) => !e.ends_at) || {};
    return {
      url, name: str(r.full_name), headline: str(r.headline || r.occupation), about: str(r.summary),
      current_company: str(now.company),
      experience: list(r.experiences).map((e) => ({ title: str(e.title), company: str(e.company), description: str(e.description) })),
      education: list(r.education),
      posts: [...list(r.articles), ...list(r.activities)].map((p) => ({ text: str(p.title), date: str(p.published_date || "") })),
      avatar: str(r.profile_pic_url), default_avatar: false,
    };
  },
};

export function summarize(rows, inputs) {
  const by = new Map(rows.filter((r) => r.url).map((r) => [r.url, r]));
  const errors = {}, fill = Object.fromEntries(FIELDS.map((f) => [f, 0]));
  let ok = 0, usable = 0;
  const aboutChars = [];
  for (const url of inputs) {
    const r = by.get(url);
    if (!r) { errors.missing = (errors.missing || 0) + 1; continue; }
    if (r.error) { errors[r.error] = (errors[r.error] || 0) + 1; continue; }
    ok++;
    const has = {
      name: !!r.name, headline: !!r.headline, about: !!r.about, about_full: !!r.about && !truncated(r.about),
      current_company: !!r.current_company, experience: r.experience.length > 0,
      experience_detail: r.experience.some((e) => e.description), education: r.education.length > 0,
      posts: r.posts.some((p) => p.text), avatar: !!r.avatar && !r.default_avatar,
    };
    for (const f of FIELDS) if (has[f]) fill[f]++;
    if (r.about) aboutChars.push(r.about.length);
    // enough for a bot's context: something beyond the name and the school
    if (has.headline || has.about || has.experience || has.posts) usable++;
  }
  const pct = (n, of) => of ? Math.round((n / of) * 1000) / 10 : null;
  aboutChars.sort((a, b) => a - b);
  return {
    sent: inputs.length, delivered: ok, success_pct: pct(ok, inputs.length), usable, usable_pct: pct(usable, inputs.length),
    fill_pct: Object.fromEntries(FIELDS.map((f) => [f, pct(fill[f], ok)])),
    about_chars_median: aboutChars.length ? aboutChars[Math.floor(aboutChars.length / 2)] : null, errors,
  };
}

async function http(url, init = {}) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) { const e = new Error(`${res.status}: ${text.slice(0, 300)}`); e.status = res.status; throw e; }
  try { return JSON.parse(text); } catch { return text.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); }
}

const run = {
  async brightdata(key, inputs, o) {
    const API = "https://api.brightdata.com/datasets/v3", h = { authorization: `Bearer ${key}`, "content-type": "application/json" };
    const id = o.snapshot || (await http(`${API}/trigger?dataset_id=gd_l1viktl72bvl7bjuj0&format=json&include_errors=true`, { method: "POST", headers: h, body: JSON.stringify({ input: inputs.map((url) => ({ url })) }) })).snapshot_id;
    console.error(`snapshot ${id}`);
    for (const t0 = Date.now(); ;) {
      const s = (await http(`${API}/progress/${id}`, { headers: h })).status;
      if (s === "ready") break;
      if (s === "failed" || Date.now() - t0 > 30 * 60e3) throw new Error(`snapshot ${id} is ${s}`);
      await sleep(10000);
    }
    return { id, raw: await http(`${API}/snapshot/${id}?format=json`, { headers: h }) };
  },
  // a free account takes at most 10 profiles a run (11-30: "Free users are limited to 10 items per run"): --batch 10
  async apify(key, inputs, o) {
    const API = "https://api.apify.com/v2", h = { authorization: `Bearer ${key}`, "content-type": "application/json" };
    const size = Number(o.batch) || 10, raw = [], ids = [];
    for (let i = 0; i < inputs.length; i += size) {
      const started = (await http(`${API}/acts/harvestapi~linkedin-profile-scraper/runs`, { method: "POST", headers: h, body: JSON.stringify({ profileScraperMode: "Profile details no email ($4 per 1k)", queries: inputs.slice(i, i + size) }) })).data;
      ids.push(started.id);
      let r = started;
      for (const t0 = Date.now(); !["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"].includes(r.status); r = (await http(`${API}/actor-runs/${started.id}`, { headers: h })).data) {
        if (Date.now() - t0 > 30 * 60e3) throw new Error(`run ${started.id} is ${r.status}`);
        await sleep(5000);
      }
      if (r.status !== "SUCCEEDED") throw new Error(`run ${started.id} ${r.status}`);
      const items = await http(`${API}/datasets/${r.defaultDatasetId}/items?clean=true&format=json`, { headers: h });
      const limit = items.find((x) => /limited to \d+ items per run/i.test(x.error || ""));
      if (limit) throw new Error(`${limit.error} (use --batch with a smaller number)`);
      raw.push(...items);
      console.error(`run ${started.id}: ${Math.min(i + size, inputs.length)}/${inputs.length}`);
    }
    return { id: ids[0] + (ids.length > 1 ? `-x${ids.length}` : ""), raw };
  },
  async enrichlayer(key, inputs) {
    const raw = [];
    for (const url of inputs) {
      try {
        const r = await http(`https://enrichlayer.com/api/v2/profile?profile_url=${encodeURIComponent(url)}&use_cache=if-present`, { headers: { authorization: `Bearer ${key}` } });
        raw.push({ ...r, __input: url });
      } catch (e) {
        raw.push({ __input: url, __error: e.status === 404 ? "not_found" : `http_${e.status || "error"}` });
        if (e.status === 401 || e.status === 403 || e.status === 402) break;
        if (e.status === 429) await sleep(60000);
      }
      await sleep(1200);
    }
    return { id: `el${Date.now().toString(36)}`, raw };
  },
};

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === "--dry-run") o.dry = true; else if (a.startsWith("--")) o[a.slice(2)] = argv[++i]; }
  return o;
}

function keyOf(provider) {
  const env = { brightdata: "BRIGHTDATA_API_KEY", apify: "APIFY_TOKEN", enrichlayer: "ENRICHLAYER_API_KEY" }[provider];
  if (process.env[env]) return process.env[env].trim();
  try { return readFileSync(join(homedir(), `.config/intercontext/${provider}-key`), "utf8").trim(); } catch { return ""; }
}

async function main() {
  const o = args(process.argv.slice(2));
  if (o.summarize) {
    const saved = JSON.parse(readFileSync(o.summarize, "utf8"));
    const provider = o.provider || saved.provider;
    const rows = (saved.raw || saved).map(normalize[provider]);
    console.log(JSON.stringify(summarize(rows, [...new Set(rows.map((r) => r.url).filter(Boolean))]), null, 1));
    return;
  }
  const provider = o.provider;
  if (!run[provider]) throw new Error("--provider brightdata|apify|enrichlayer");
  const raw = o.urls ? o.urls.split(",") : o.file ? readFileSync(o.file, "utf8").split(/\s+/) : [];
  const inputs = [...new Set(raw.map(linkedInUrl).filter(Boolean))].slice(0, Number(o.limit) || 5000);
  if (!o.snapshot && !inputs.length) throw new Error("give --urls or --file");
  const price = { brightdata: 1.5, apify: 4, enrichlayer: 24 }[provider];
  if (o.dry) { console.log(JSON.stringify({ provider, urls: inputs.length, est_cost_usd: Math.round(inputs.length * price) / 1000 })); return; }
  const key = keyOf(provider);
  if (!key) throw new Error(`no key for ${provider}`);
  const t0 = Date.now();
  const { id, raw: got } = await run[provider](key, inputs, o);
  const records = Array.isArray(got) ? got : [];
  const out = join(HERE, "out");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${provider}-${id}.json`), JSON.stringify({ provider, raw: records }, null, 1));
  const sent = inputs.length ? inputs : [...new Set(records.map((r) => normalize[provider](r).url).filter(Boolean))];
  const summary = { provider, id, seconds: Math.round((Date.now() - t0) / 1000), ...summarize(records.map(normalize[provider]), sent) };
  writeFileSync(join(out, `${provider}-${id}.summary.json`), JSON.stringify(summary, null, 1));
  console.log(JSON.stringify(summary, null, 1));
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
