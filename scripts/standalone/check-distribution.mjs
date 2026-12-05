import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const ref = process.argv[2] || "HEAD";
if (!process.argv[2] && !existsSync(join(root, ".git"))) {
  console.log("Skipped Git distribution check for source archive. Run in a clone to verify the tracked file manifest.");
  process.exit(0);
}
const tree = git("rev-parse", "--verify", "--end-of-options", ref + "^{tree}").trim();
const manifest = "scripts/standalone/public-files.txt";
const files = git("ls-tree", "--full-tree", "-r", "-z", tree).split("\0").filter(Boolean).map(line => {
  const tab = line.indexOf("\t");
  const mode = line.slice(0, line.indexOf(" "));
  if (mode !== "100644" && mode !== "100755") throw new Error("Distribution requires ordinary files");
  return line.slice(tab + 1);
});
const allowed = git("show", tree + ":" + manifest).split("\n").filter(Boolean);
const sorted = [...files].sort();
if (allowed.join("\n") !== sorted.join("\n")) {
  const missing = allowed.filter(path => !files.includes(path));
  const unexpected = files.filter(path => !allowed.includes(path));
  throw new Error(JSON.stringify({ missing, unexpected }));
}
const privatePath = /^(?:[.]github\/|aie-shanghai\/|project-hub-mcp\/|relink\/|relink-relay\/pool\/|research(?:_notes)?\/|model-gateway\/worker\/live-)|(?:^|\/)(?:wrangler(?:[.][^/]+)?[.](?:toml|jsonc?)|person_draft[.]sql|[.]env(?:[.]|$)|[.]dev[.]vars(?:[.]|$))/i;
for (const path of files) {
  if (path === "context/test/support/wrangler.local.jsonc" || path === ".github/workflows/standalone-ci.yml") continue;
  if (privatePath.test(path) && !path.endsWith(".example")) throw new Error("Private path in distribution: " + path);
}
const bioSources = files.filter(path => path.startsWith("model-gateway/sources/"));
if (bioSources.length !== 1 || bioSources[0] !== "model-gateway/sources/example.md") throw new Error("Distribution must contain only the Bio example source");
if (JSON.parse(git("show", tree + ":package.json")).private !== true) throw new Error("The root package must be private");
console.log(`${files.length} files match the Standalone distribution manifest.`);
if (!files.some(path => /^LICENSE(?:[.]|$)/i.test(path))) {
  console.log("Publication still requires an approved project license.");
}
