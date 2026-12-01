// Homepages the person wrote in their own CV that a plain fetch could not read (JavaScript-drawn, fetch failed):
// render each in ego lite and keep its text (no name check: the address is theirs). Read-only, 5-10 s apart.
const fs = await import("node:fs/promises");
const DIR = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/prebuilt";
const todo = JSON.parse(await fs.readFile(`${DIR}/homepage_render.json`, "utf8"));
await fs.mkdir(`${DIR}/homepage_render`, { recursive: true });
const task = await taskSpace("NeurIPS CV people: render homepages from their CVs");
const page = task.page("p1");
console.log({ taskSpaceId: task.spaceId });
for (const t of todo) {
  try {
    await page.goto(t.url, { timeout: 40000 });
    await page.waitForTimeout(4000);
    const r = await page.evaluate(() => ({ url: location.href, title: document.title, text: (document.body.innerText || "").replace(/\n{2,}/g, "\n").trim() }));
    await fs.writeFile(`${DIR}/homepage_render/${t.h}.json`, JSON.stringify({ ...t, ...r }));
    console.log(t.h, r.text.length, r.title.slice(0, 50));
  } catch (e) { console.log("ERR", t.h, String(e).slice(0, 120)); }
  await new Promise((r) => setTimeout(r, 5000 + Math.random() * 5000));
}
await task.finish({ keep: [] });
