// LOCAL ONLY. Writes the fictional fixture into a running local stack (start.sh): waits for the site to answer, then
// POST /__local/seed. A second run does nothing (the relay keeps a local:seeded marker); reset.sh starts over.
// Usage: node scripts/neurip-local/seed.mjs [base]   (default http://127.0.0.1:8797)
const base = process.argv[2] || `http://127.0.0.1:${process.env.PORT || 8797}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; ; i++) {
  const up = await fetch(`${base}/favicon.ico`).then((r) => r.status < 500, () => false);
  if (up) break;
  if (i > 120) { console.error(`seed: ${base} did not answer in 60 s`); process.exit(1); }
  await sleep(500);
}
const r = await fetch(`${base}/__local/seed`, { method: "POST" });
const body = await r.json().catch(() => ({}));
console.log(JSON.stringify(body));
if (!r.ok) process.exit(1);
console.log(`seed: done. Open ${base.replace("127.0.0.1", "localhost")}/__local/login in the browser to sign in as the bot's owner.`);
