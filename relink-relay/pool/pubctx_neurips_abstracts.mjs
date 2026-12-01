// Official paper abstracts (11-18): neurips.cc's event API (/api/miniconf/events/<id>?format=json) carries `abstract`
// only for a signed-in visitor, so this runs inside the user's own browser session (ego-browser, already signed in):
//   ego-browser nodejs < pubctx_neurips_abstracts.mjs      (one round of N papers; run again until "left": 0)
// One paper at a time, ~0.4 s apart; stops at the first 401 / 403 / 429 or failed fetch and never retries around it.
// Each answer goes to pubctx/abs/<id>.json (src neurips) and replaces an OpenAlex one; pubctx_build.py reads them.
// TODO lists the paper ids still to ask (make it once from pubctx.sqlite: select id from paper); SPACE is the
// ego-browser task space with a neurips.cc tab open. Set POOL, TODO and SPACE before running.
const fs = await import("node:fs/promises");
const POOL = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/";
const ABS = POOL + "pubctx/abs/";
const TODO = POOL + "pubctx/abs-todo.json";
const SPACE = 61;
const N = 600;
const task = await taskSpace(SPACE);
const page = task.page("p1");
let todo = JSON.parse(await fs.readFile(TODO, "utf8"));
let n = 0, hit = 0, stop = "";
for (const id of todo.slice(0, N)) {
  let r;
  try { r = await page.fetch(`/api/miniconf/events/${id}?format=json`, { timeout: 20000 }); } catch (e) { stop = "fetch " + e.message; break; }
  if (r.status === 401 || r.status === 403 || r.status === 429) { stop = "status " + r.status; break; }
  n++;
  if (r.status === 200) {
    let j = null; try { j = JSON.parse(r.body); } catch {}
    if (j && j.id) {
      const ab = String(j.abstract || "").trim();
      const rec = ab ? { abstract: ab, src: "neurips", url: `https://neurips.cc${j.virtualsite_url || ""}`, pdf: j.paper_pdf_url || null, title: j.name } : { miss: "neurips" };
      // an official abstract replaces an earlier OpenAlex one; a miss keeps what is there
      if (ab) { await fs.writeFile(ABS + id + ".json", JSON.stringify(rec)); hit++; }
      else { try { await fs.access(ABS + id + ".json"); } catch { await fs.writeFile(ABS + id + ".json", JSON.stringify(rec)); } }
    }
  }
  await new Promise((res) => setTimeout(res, 400));
}
todo = todo.slice(n);
await fs.writeFile(TODO, JSON.stringify(todo));
console.log(JSON.stringify({ asked: n, abstracts: hit, left: todo.length, stop }));
