import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

function check(ok, label, fix) {
  console.log(ok ? "OK    " + label : "FIX   " + label + " — " + fix);
  if (!ok) process.exitCode = 1;
}
const [major, minor] = process.versions.node.split(".").map(Number);
check(major > 22 || major === 22 && minor >= 15, "Node.js", "install Node.js 24");
const python = process.env.DOCUMENT_PYTHON || ".artifacts/standalone/converter-env/bin/python";
const converter = spawnSync(python, ["-c", "import sys, pypdf, docx, pptx, openpyxl; sys.exit(sys.version_info < (3,10))"]);
check(converter.status === 0, "Python document reader", "create the Python 3.10+ environment and install requirements in README step 1");
check(spawnSync("llama-server", ["--version"]).status === 0, "llama-server", "install llama.cpp (macOS: brew install llama.cpp)");
check(existsSync(resolve(process.env.EMBED_MODEL_PATH || ".artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf")), "Embedding model", "download and verify the GGUF file in README step 2");
for (const file of ["node_modules/marked/package.json", "bio/worker/node_modules/wrangler/bin/wrangler.js", "andbot-join/node_modules", "card-render/node_modules"]) {
  check(existsSync(file), file, "run the npm ci commands in README step 1");
}
const bio = existsSync(".env.bio") ? parseEnv(readFileSync(".env.bio", "utf8")) : {};
const env = process.env;
const custom = [env.MODEL_NAME, env.MODEL_BASE_URL, env.MODEL_API_KEY].some(v => v !== undefined);
const configured = custom ? [env.MODEL_NAME, env.MODEL_BASE_URL, env.MODEL_API_KEY].every(v => v?.trim()) : !!(env.DEEPSEEK_API_KEY || bio.DEEPSEEK_API_KEY)?.trim();
check(configured, "Text provider configuration (offline check)", "configure a provider in README step 3");
