// figure-pick evaluation: ask each person's bot, then show what the figure step picks and why
import fs from "node:fs"; import os from "node:os";
const K = fs.readFileSync(os.homedir() + "/.config/relink/ops_key", "utf8").trim();
const B = "https://relink-relay.luckily-app.workers.dev";
const cases = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), cache = process.argv[3];
const ans = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, "utf8")) : {};
const post = (p, b) => fetch(B + p, { method: "POST", headers: { "x-relay-key": K, "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
const out = await Promise.all(cases.map(async (c) => {
  const k = `${c.h}|${c.q}`;
  if (!ans[k]) ans[k] = (await post(`/admin/ask/${c.h}`, { question: c.q })).answer || "";
  const lib = await fetch(`${B}/admin/figlib/${c.h}`, { headers: { "x-relay-key": K } }).then((r) => r.json());
  const r = await post(`/admin/figpick/${c.h}`, { question: c.q, answer: ans[k] });
  const name = (id) => (lib.find((x) => `L${x.id}` === id) || {}).title || id;
  return { ...c, visual: r.visual, picks: (r.picks || []).map((p) => `${name(p.id)}  <= "${p.supports}"`), top: (r.cands || []).slice(0, 4).map((x) => `${x.title} [d ${x.dense} kw ${x.kw}${x.link ? " link" : ""}]`), rejected: r.rejected, answer: ans[k].slice(0, 160).replace(/\n/g, " ") };
}));
fs.writeFileSync(cache, JSON.stringify(ans, null, 1));
for (const o of out) { console.log(`\n### ${o.h}: ${o.q}   (expect: ${o.expect})`); console.log("  answer:", o.answer); console.log("  visual:", o.visual, "| picks:", o.picks.length ? "" : "none", o.rejected ? `(dropped ${o.rejected})` : ""); o.picks.forEach((p) => console.log("    +", p)); console.log("  top recall:"); o.top.forEach((t) => console.log("    -", t)); }
