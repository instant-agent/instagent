import { timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList } from "node:net";
import { publicHttpUrl } from "../../relink-relay/live/public-fetch.js";

const reserved = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) reserved.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]) {
  reserved.addSubnet(address, prefix, "ipv6");
}
const unicast = new BlockList();
unicast.addSubnet("2000::", 3, "ipv6");

function isPublic({ address, family }) {
  if (family === 4) return !reserved.check(address, "ipv4");
  return family === 6 && unicast.check(address, "ipv6") && !reserved.check(address, "ipv6");
}

const requestLimit = 8 * 1024 * 1024;
const hopHeaders = ["connection", "content-length", "expect", "host", "keep-alive", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"];
const responseHeaders = [
  "access-control-allow-credentials", "access-control-allow-headers", "access-control-allow-methods", "access-control-allow-origin",
  "cf-mitigated", "content-disposition", "content-encoding", "content-language", "content-length", "content-security-policy", "content-type",
  "cross-origin-resource-policy", "location", "retry-after", "set-cookie", "x-andbot-relay", "x-content-type-options", "x-ratelimit-remaining",
];

function allowedKey(given, key) {
  if (typeof given !== "string") return false;
  const bytes = Buffer.from(given);
  return bytes.length === key.length && timingSafeEqual(bytes, key);
}

async function readRequest(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > requestLimit) throw new Error("request too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function startPublicFetch(keyValue, { resolve = lookup, requestHttp = httpRequest, requestHttps = httpsRequest } = {}) {
  const key = Buffer.from(keyValue);
  if (key.length < 32) throw new Error("local fetch key is too short");
  const server = createServer({ requestTimeout: 30000 }, async (req, res) => {
    if (req.url !== "/fetch" || req.method !== "POST" || !allowedKey(req.headers["x-local-fetch-key"], key)) {
      res.writeHead(404).end();
      return;
    }
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    let timer;
    try {
      const { url: raw, method, headers, body, timeout } = await readRequest(req);
      const url = publicHttpUrl(raw);
      if (!["GET", "HEAD", "POST"].includes(method) || body != null && (method !== "POST" || typeof body !== "string")) {
        res.writeHead(400).end();
        return;
      }
      const outgoingHeaders = new Headers(headers);
      for (const header of [...hopHeaders, ...String(outgoingHeaders.get("connection") || "").split(",")]) {
        if (header.trim()) outgoingHeaders.delete(header.trim());
      }
      if (body != null) outgoingHeaders.set("content-length", String(Buffer.byteLength(body)));
      timer = setTimeout(() => controller.abort(), Math.max(1, Math.min(Number(timeout) || 20000, 120000)));
      const addresses = await resolve(url.hostname, { all: true });
      if (!addresses.length || addresses.some(address => !isPublic(address))) throw new Error("non-public DNS target");
      controller.signal.throwIfAborted();
      const request = url.protocol === "https:" ? requestHttps : requestHttp;
      const upstream = request(url, {
        method, headers: Object.fromEntries(outgoingHeaders), signal: controller.signal, agent: false,
        lookup: (_host, options, callback) => {
          const allowed = options.family ? addresses.filter(item => item.family === options.family) : addresses;
          if (!allowed.length) callback(new Error("no permitted DNS address"));
          else if (options.all) callback(null, allowed);
          else callback(null, allowed[0].address, allowed[0].family);
        },
      }, response => {
        const headers = Object.fromEntries(responseHeaders.filter(name => response.headers[name] !== undefined)
          .map(name => [name, response.headers[name]]));
        res.writeHead(response.statusCode, headers);
        response.on("error", () => res.destroy());
        response.pipe(res);
      });
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502).end();
        else res.destroy();
      });
      upstream.end(body);
    } catch {
      if (!res.headersSent && !res.destroyed) res.writeHead(502).end();
    } finally {
      if (timer) {
        if (res.writableEnded || res.destroyed) clearTimeout(timer);
        else res.once("close", () => clearTimeout(timer));
      }
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => { server.close(); server.closeAllConnections(); },
  };
}
