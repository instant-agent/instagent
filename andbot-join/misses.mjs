// The misses log (10-28): what people added on lab.and.bot/join (or in a chat) that was read but gave nothing usable.
//   node misses.mjs                         list the open ones
//   node misses.mjs all                     list everything, resolved too
//   node misses.mjs resolve <id> <file>     put the text in <file> into that person's draft as their material, mark resolved
//   node misses.mjs close <id> [note]       mark resolved without adding anything
import { readFileSync } from "node:fs";

const KEY = readFileSync(process.env.HOME + "/.config/relink/join_reader_key", "utf8").trim();
const API = process.env.JOIN_API || "https://lab.and.bot/join/api";
const REASON = {
  refused: "网站不让程序读", short_unresolved: "短链接没打开", not_profile: "不是本人主页（单篇内容）", unrelated: "看不出和本人的关系",
  login_wall: "要登录才看得到", unsupported: "文件格式读不了", bad_link: "不像一个链接", empty: "没读到文字", thin: "读到的太少",
  error: "读的时候出错", verify: "遇到人工验证", reader_failed: "登录后也没读到", reader_stuck: "一天了还没读到", im_unread: "聊天里发的没读到", doc_private: "飞书文档不是公开的", capped: "同一知识库文档太多，没读", skipped: "跳过了"
};
const call = (path, body) => fetch(API + path, { method: body ? "POST" : "GET", headers: { "x-reader-key": KEY, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
  .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j)}`); return j; });

const [cmd, id, arg] = process.argv.slice(2);
if (!cmd || cmd === "all") {
  const { misses, open } = await call(`/misses?status=${cmd === "all" ? "all" : "open"}`);
  console.log(`还没处理的：${open} 条${cmd === "all" ? `（下面列出全部 ${misses.length} 条）` : ""}\n`);
  for (const m of misses) {
    console.log(`[${m.id}] ${m.at.slice(0, 16).replace("T", " ")}  ${REASON[m.code] || m.code}${m.status === "resolved" ? "（已处理）" : ""}`);
    console.log(`  谁：${m.name || "（没填名字）"}${m.contact ? ` · ${m.contact}` : ""}${m.channel ? ` · ${m.channel}` : ""}${m.draft ? ` · 草稿 ${m.draft}` : ""}`);
    console.log(`  内容：${m.item}`);
    if (m.reason) console.log(`  说明：${m.reason}`);
    if (m.note) console.log(`  处理备注：${m.note}`);
    console.log("");
  }
} else if (cmd === "resolve" && id && arg) {
  const text = readFileSync(arg, "utf8");
  const r = await call(`/misses/${id}/resolve`, { text, note: `人工补充 ${text.length} 字` });
  console.log(r.ok ? `已放进草稿，标记为已处理（${text.length} 字）` : r);
} else if (cmd === "close" && id) {
  const r = await call(`/misses/${id}/resolve`, { note: process.argv.slice(4).join(" ") || arg || "" });
  console.log(r.ok ? "已标记为已处理" : r);
} else {
  console.log("用法：node misses.mjs [all] | resolve <id> <文件> | close <id> [备注]");
}
