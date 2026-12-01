#!/usr/bin/env node
// Push the team's shared docs into the hub's KV so the hub agent can read them (hub_docs / hub_read_doc).
// Usage: node sync-docs.mjs   (re-run after the docs change)
// Docs that are no longer listed are removed from KV, except uploaded ones (source "upload", from hub_put_doc / PUT /docs),
// which stay; an upload newer than the local file wins over it.
import { readFileSync, writeFileSync, mkdtempSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");
const shared = join(homedir(), "Desktop/aie shanghai/项目中枢文档");
const DOCS = [
  // product (copies kept in ~/Desktop/aie shanghai/项目中枢文档)
  { name: "产品层", kind: "产品", file: join(shared, "产品层.md"), about: "a network 产品层：instant agent 是什么、找高意图密度人群、网络效应三阶段、竞品对比、三条验证线（NeurIPS / 钉钉 / 千问）" },
  { name: "冲刺规划 1113-1206", kind: "产品", file: join(shared, "a network 冲刺规划 1113-1206.md"), about: "11-19 作者试用 → 11-26 邀约上线：用户规模推算、谁做什么、模块 → 问题 → 需求点、NeurIPS 计划" },
  { name: "智能体会有网络效应吗", kind: "产品", file: join(shared, "智能体会有网络效应吗（Andrew Chen 中英）.md"), about: "Andrew Chen 2026-10 文章中英对照：智能体的获客与参与网络效应、网络效应在哪一层" },
  // retrospectives
  { name: "AIE shanghai 冷启复盘 1108", kind: "复盘", file: join(shared, "复盘/AIE shanghai 冷启复盘-1108.md"), about: "AIE 上海 1,500 人冷启试验复盘（11-05/06）：留存、轮次、成本 $77.2、互相看见与意图认识、有没有 2ⁿ 网络、跨 IM 各渠道对比、1,700+ 条用户需求分析和没做好的原因" },
  // design: front-end framework, specs, Claude Design canvases
  { name: "前端设计规范", kind: "设计", file: join(repo, "DESIGN.md"), about: "网页端（/、/join、/join/review、/bind、答案页）的设计规范：视觉语言、组件、信息架构、状态规则" },
  { name: "neu.rip spec 1119", kind: "设计", file: join(shared, "设计/neu.rip-spec-1119.md"), about: "neu.rip（NeurIPS 受邀者 agent 入口）规格：特邀链接、两步确认、待办/对话页签、信箱、第一版做了什么" },
  { name: "Claude Design · 入驻原型", kind: "设计", file: join(shared, "设计/ClaudeDesign-入驻原型.md"), about: "and.bot 入驻原型（Claude Design 画布转文字）：网页 PC/手机、iMessage、WhatsApp、飞书、微信里的入驻流程，谁能看到什么" },
  { name: "Claude Design · 对得上卡片", kind: "设计", file: join(shared, "设计/ClaudeDesign-对得上卡片.md"), about: "对得上卡片 v2 样例（一卡一点，手机竖屏 400×640）" },
  { name: "neu.rip Mutual 与人物卡 1125", kind: "设计", file: join(shared, "设计/neu.rip-Mutual与人物卡-1125.md"), about: "neu.rip Mutual 页一行筛选（全部 · 敲门 · 互连 · 推荐 | 活动，已定 A 版）、/conn 关系日志怎么驱动 Mutual 和对话卡（刷新时机、新、原地变、徽标）、对话里人物卡的新方向（一次 6 张、@handle 在顶、三句话：关联/在做/人味细节，点开全屏横滑，不要按钮）、测试账号 simconna/simconnb" },
  { name: "Claude Design · 道具图标", kind: "设计", file: join(shared, "设计/ClaudeDesign-道具图标.md"), about: "neu.rip 道具图标系统：六个维度的形状和颜色、42 个图形、技术栈与代码库的写法" },
  // testing: the designs being tested now
  { name: "万人测试-推荐策略 1118", kind: "测试", file: join(shared, "测试/万人测试-推荐策略-1118.md"), about: "NeurIPS 数万人测试方案：AIE 复盘、线上推荐策略、推送规则、五个阶段、量级预估、待定事项" },
  { name: "动力机制设计 1122", kind: "测试", file: join(shared, "测试/动力机制-设计-1122.md"), about: "会期动力机制：新信息驱动的发现、拒绝无声、桌、模拟结果、规模化要改的地方" },
  { name: "对话测试与问题总表 1125", kind: "测试", file: join(shared, "测试/测试与问题总表-1125.md"), about: "neu.rip 对话测试 11-23 到 11-25 的最新结果（Sonnet），以及发现并处理过的全部问题：每条的原因、修法（分支）、是否已验证；11-23 五项通用改法的进度；还开着的问题；测量本身的修正（DeepSeek、答案键、花费上限）" },
  { name: "测试复验（持续更新）", kind: "测试", file: join(shared, "测试/测试复验.md"), about: "neu.rip staging 各项对话测试（超长对话、找人硬条件、图查询、跨层回忆、主对话集）的最新复验结果、失败归因、超长对话错例和下一步；网页版在 instagent.network/tests（分享链接见文档第一行）；测试窗口每轮跑完更新" },
  { name: "对话测试三轮归因 1123", kind: "测试", file: join(shared, "测试/对话测试-三轮归因-1123.md"), about: "30 组对话三轮测试的失分归因和五项通用改法" },
  // security (11-24: the user asked for the audit conclusions brief to be a team doc)
  { name: "安全审计处理结论 1124", kind: "安全", file: join(shared, "安全/审计处理结论简报-1124.md"), about: "11-22 静态代码审计的处理结论：§3 的 14 项问题和 §4 设计风险怎么修的（三批，已上线）、模型花费告警、有意不做的（staging 与生产共用渠道密钥、开源就绪度）、建议的新一轮扫描范围" },
  { name: "instagent data & legal issues 1124", kind: "安全", file: join(shared, "安全/instagent-data-legal-issues-1124.md"), about: "给法务和纳塔的数据合规说明（供起草 Terms of Use）：这个产品做啥、四个要点（定向邀请/邀请测试试用、用户活动和数据在境外、用户数据自主、开源边界）、以陈宇森账号走邮件→网页→IM、数据从哪来存在哪交给谁（Cloudflare 四层加密、第三方 MCP）、用户能控制什么；带真实界面的 HTML 在 ~/Desktop/NeurIPS 2026" },
  // engineering + collaboration
  { name: "IM 交接 1125", kind: "工程", file: join(shared, "工程/IM交接-1125.md"), about: "relay 接入的所有聊天渠道（Loop 的 iMessage/WhatsApp、飞书、钉钉 Stream、微信客服、企业微信、网页/邮件/MCP）：每个渠道怎么进、怎么出、配置名字和存放位置（不含密钥值）、身份绑定、测试环境、部署、运维速查、待办；§1.5 照 AIE shanghai 复制出 instagent bot 的计划（同企业新应用，Loop 原号码扩线，企业微信不做）" },
  { name: "架构总览", kind: "工程", file: join(repo, "docs/ARCHITECTURE.md"), about: "各个 Worker、存储、渠道怎么连在一起，代码归属（10-31 版）" },
  { name: "Hub 文档：目录、怎么取、怎么上传", kind: "协作", file: join(shared, "Hub文档目录与上传.md"), about: "hub 里有哪些文档（按类别）；怎么取：钉钉里问 instagent 要链接（url / md_url，30 天，安全类只限团队）、agent 用 hub_docs / hub_read_doc、脚本带 key 拿 raw_url；怎么上传和更新：任何人或 agent 用 hub_put_doc / PUT /docs（同名即更新，记录谁传的），或衣鹏电脑上的 sync-docs；规矩" },
  { name: "协作规则", kind: "协作", file: join(here, "docs/协作规则.md"), about: "上线、发布队列、测试环境、分工的规则" },
  { name: "发布队列", kind: "协作", file: join(homedir(), "Desktop/aie shanghai/发布队列.md"), about: "intercontext-43 维护的发布队列：每个 q/* 分支改了什么、测试、上线状态" },
];
const wr = (args) => execFileSync("npx", ["wrangler", "kv", "key", ...args, "--remote", "--binding", "HUB"], { cwd: here, stdio: ["ignore", "pipe", "inherit"] }).toString();

// the two core docs (产品PRD / 技术方案, kind 核心) are kept by the daily refresh job in
// ~/Library/Application Support/instagent/project-hub; keep their entries, never delete them
let previous = [], core = [], uploads = [];
try {
  const old = JSON.parse(wr(["get", "docs:index", "--text"]));
  core = old.filter((d) => d.kind === "核心");
  uploads = old.filter((d) => d.kind !== "核心" && d.source === "upload");
  previous = old.filter((d) => d.kind !== "核心" && d.source !== "upload").map((d) => d.name);
} catch {}

const tmp = mkdtempSync(join(tmpdir(), "hub-docs-"));
const index = [...core];
for (const d of DOCS) {
  let text;
  try { text = readFileSync(d.file, "utf8"); } catch { console.warn("skip (missing)", d.file); continue; }
  const up = uploads.find((u) => u.name === d.name);
  if (up && Date.parse(up.updated_at || 0) > statSync(d.file).mtimeMs) { console.log("kept upload (newer than the local file):", d.name, "by", up.updated_by); continue; }
  const f = join(tmp, "doc.md");
  writeFileSync(f, text);
  wr(["put", "doc:" + d.name, "--path", f]);
  index.push({ name: d.name, kind: d.kind, about: d.about, chars: text.length, synced_at: new Date().toISOString(), updated_at: new Date(statSync(d.file).mtimeMs).toISOString(), updated_by: "sync-docs (Peng's Mac)" });
}
for (const u of uploads) if (!index.some((d) => d.name === u.name)) index.push(u);
const f = join(tmp, "index.json");
writeFileSync(f, JSON.stringify(index));
wr(["put", "docs:index", "--path", f]);
// team roles (who owns what) for hub_team
{
  const team = join(shared, "团队分工.json");
  try { JSON.parse(readFileSync(team, "utf8")); wr(["put", "team", "--path", team]); console.log("team synced"); }
  catch (e) { console.warn("team skipped:", e.message); }
}
for (const name of previous) if (!index.some((d) => d.name === name)) { wr(["delete", "doc:" + name]); console.log("removed", name); }
console.log("synced", index.map((d) => d.name).join(", "));
