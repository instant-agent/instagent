// fill the record + embedding for every figure that lacks them, person by person
import fs from "node:fs"; import os from "node:os";
const K = fs.readFileSync(os.homedir() + "/.config/relink/ops_key", "utf8").trim();
const B = "https://relink-relay.luckily-app.workers.dev";
const hs = fs.readFileSync(process.argv[2], "utf8").split(/\s+/).filter(Boolean), PAR = +(process.argv[3] || 4);
const q = [...hs]; let tot = 0, fail = 0;
await Promise.all(Array.from({ length: PAR }, async () => {
  while (q.length) {
    const h = q.shift();
    for (let round = 0; round < 30; round++) {
      const j = await fetch(`${B}/admin/figindex/${h}?limit=8`, { method: "POST", headers: { "x-relay-key": K } }).then((r) => r.json()).catch(() => ({ failed: 1, remaining: 1 }));
      tot += j.done || 0; fail += j.failed || 0;
      if (!j.remaining && !(j.failed > 0 && round < 3)) break;
    }
    console.log(h, "done; total", tot, "failed", fail);
  }
}));
console.log("reindexed", tot, "failed", fail);
