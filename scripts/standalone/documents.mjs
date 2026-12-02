import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./convert.py", import.meta.url));
export function localDocuments(python, key) {
  const server = createServer(async (req, res) => {
    const finish = (status, body = "") => res.writeHead(status, { "content-type": "text/plain;charset=utf-8" }).end(body);
    if (req.headers["x-document-key"] !== key) return finish(403);
    const kind = /^\/(pdf|docx|pptx|xlsx)$/.exec(req.url)?.[1];
    if (!kind || req.method !== "POST") return finish(404);
    const parts = [];
    let size = 0;
    try {
      for await (const part of req) {
        size += part.length;
        if (size > 25 * 1024 * 1024) return finish(413);
        parts.push(part);
      }
      const child = spawn(python, [script, kind], { stdio: ["pipe", "pipe", "ignore"], timeout: 45000, killSignal: "SIGKILL" });
      child.stdin.on("error", () => {});
      child.stdin.end(Buffer.concat(parts));
      const output = [];
      child.stdout.on("data", chunk => output.push(chunk));
      const status = await new Promise((resolve, reject) => child.once("error", reject).once("close", resolve));
      const text = Buffer.concat(output).toString("utf8").trim();
      if (status === 3) return finish(413);
      if (status !== 0 || !text) return finish(422);
      finish(200, text);
    } catch {
      finish(503);
    }
  });
  return server;
}
