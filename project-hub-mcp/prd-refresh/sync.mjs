#!/usr/bin/env node
// Put the two core docs into the project hub's KV (doc:<name>) and keep docs:index current.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";

const H = join(homedir(), "Library/Application Support/instagent/project-hub");
const NS = "d5b4b246f472473d8d2ffcdbc475ed84"; // HUB namespace of project-hub-mcp
const CORE = [
  { name: "产品PRD（线上）", kind: "核心", file: join(H, "docs/产品PRD（线上）.md"), about: "最核心：线上真实的产品需求文档，按模块写每个功能对用户是什么样、规则和边界，标明线上 / 排队 / 计划；随 main 的变化每天自动更新" },
  { name: "技术方案（线上）", kind: "核心", file: join(H, "docs/技术方案（线上）.md"), about: "最核心：线上真实的技术方案：各 Worker、数据流、存储、模型、发布与环境、已知缺口；随 main 的变化每天自动更新" },
];
const wr = (args) => execFileSync("npx", ["--yes", "wrangler", "kv", "key", ...args, "--remote", "--namespace-id", NS], { cwd: H, stdio: ["ignore", "pipe", "inherit"] }).toString();
const tmp = mkdtempSync(join(tmpdir(), "hub-core-"));
let index = [];
try { index = JSON.parse(wr(["get", "docs:index", "--text"])); } catch {}
for (const d of CORE) {
  const text = readFileSync(d.file, "utf8");
  const f = join(tmp, "doc.md"); writeFileSync(f, text);
  wr(["put", "doc:" + d.name, "--path", f]);
  index = index.filter((x) => x.name !== d.name);
  index.unshift({ name: d.name, kind: d.kind, about: d.about, chars: text.length, synced_at: new Date().toISOString() });
}
// core first
index.sort((a, b) => (a.kind === "核心" ? 0 : 1) - (b.kind === "核心" ? 0 : 1));
const f = join(tmp, "index.json"); writeFileSync(f, JSON.stringify(index));
wr(["put", "docs:index", "--path", f]);
console.log("synced core docs", CORE.map((d) => d.name).join(", "));
