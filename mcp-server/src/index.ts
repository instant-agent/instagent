#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

if (!process.env.BIO_DIR || !process.env.AND_BOT_API) {
  throw new Error("Set BIO_DIR to your own material directory and AND_BOT_API to your Bio Worker URL");
}
const BIO_DIR = resolve(process.env.BIO_DIR);
const AND_BOT_API = process.env.AND_BOT_API.replace(
  /\/$/,
  "",
);

type Topic = {
  id: string;
  path: string;
  title: string;
  summary: string;
};

function safeRead(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function firstHeading(md: string): string {
  const m = md.match(/^#\s+(.+?)\s*$/m);
  return m ? m[1].trim() : "";
}

function firstParagraph(md: string, max = 280): string {
  const lines = md.split(/\r?\n/);
  const buf: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (buf.length) break;
      continue;
    }
    if (/^#+\s/.test(t)) {
      if (buf.length) break;
      continue;
    }
    if (/^>/.test(t)) continue;
    buf.push(t);
    if (buf.join(" ").length > max) break;
  }
  const s = buf.join(" ").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function loadTopics(): Topic[] {
  const sourcesDir = join(BIO_DIR, "sources");
  let entries: string[];
  try {
    entries = readdirSync(sourcesDir);
  } catch {
    return [];
  }
  const topics: Topic[] = [];
  for (const name of entries) {
    if (!name.endsWith(".md")) continue;
    if (name.startsWith("_archive")) continue;
    const p = join(sourcesDir, name);
    try {
      if (!statSync(p).isFile()) continue;
    } catch {
      continue;
    }
    const text = safeRead(p) ?? "";
    topics.push({
      id: name.replace(/\.md$/, ""),
      path: p,
      title: firstHeading(text) || name.replace(/\.md$/, ""),
      summary: firstParagraph(text),
    });
  }
  topics.sort((a, b) => a.id.localeCompare(b.id));
  return topics;
}

function searchCorpus(query: string, topics: Topic[], limit: number) {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const files: Array<{ id: string; path: string; label: string }> = [
    { id: "knowledge", path: join(BIO_DIR, "knowledge.md"), label: "knowledge" },
    { id: "resume_en", path: join(BIO_DIR, "resume_en.md"), label: "resume (en)" },
    {
      id: "translation_zh",
      path: join(BIO_DIR, "translation-zh.md"),
      label: "resume (zh)",
    },
    ...topics.map((t) => ({
      id: t.id,
      path: t.path,
      label: `source: ${t.title}`,
    })),
  ];
  const results: Array<{
    source: string;
    label: string;
    snippet: string;
    line: number;
  }> = [];
  for (const f of files) {
    const text = safeRead(f.path);
    if (!text) continue;
    const lower = text.toLowerCase();
    let idx = lower.indexOf(q);
    while (idx !== -1 && results.length < limit) {
      const start = Math.max(0, idx - 120);
      const end = Math.min(text.length, idx + q.length + 180);
      const before = text.slice(0, idx);
      const line = (before.match(/\n/g) || []).length + 1;
      results.push({
        source: f.id,
        label: f.label,
        snippet:
          (start > 0 ? "…" : "") +
          text.slice(start, end).replace(/\s+/g, " ").trim() +
          (end < text.length ? "…" : ""),
        line,
      });
      idx = lower.indexOf(q, idx + q.length);
    }
    if (results.length >= limit) break;
  }
  return results;
}

async function askAndBot(
  question: string,
  maxTokens: number,
): Promise<{ text: string; meta: Record<string, unknown> }> {
  const messages: Array<{ role: string; content: string }> = [];
  messages.push({ role: "user", content: question });

  const res = await fetch(`${AND_BOT_API}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ messages, mode: "api", max_tokens: maxTokens }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`and.bot /ask failed: ${res.status} ${body.slice(0, 200)}`);
  }

  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("text/event-stream")) {
    const json = (await res.json()) as { text?: string; error?: string };
    if (json.error) throw new Error(`and.bot error: ${json.error}`);
    return { text: json.text ?? "", meta: { streamed: false } };
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let out = "";
  const meta: Record<string, unknown> = { streamed: true };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const parsed = JSON.parse(data);
        if (typeof parsed.text === "string") out += parsed.text;
        if (parsed.done) {
          for (const k of ["rag_chunks", "rag_chars", "input_chars", "usage"]) {
            if (parsed[k] !== undefined) meta[k] = parsed[k];
          }
        }
      } catch {
        // ignore
      }
    }
  }
  return { text: out, meta };
}

// --- Server bootstrap -----------------------------------------------------

const topics = loadTopics();

const server = new Server(
  { name: "andbot", version: "0.1.0" },
  { capabilities: { tools: {}, resources: {} } },
);

// Resources ----------------------------------------------------------------

const staticResources = [
  {
    uri: "bio://resume/en",
    name: "Resume (English)",
    mimeType: "text/markdown",
    path: join(BIO_DIR, "resume_en.md"),
  },
  {
    uri: "bio://resume/zh",
    name: "Resume (Chinese)",
    mimeType: "text/markdown",
    path: join(BIO_DIR, "translation-zh.md"),
  },
  {
    uri: "bio://knowledge",
    name: "Extended Knowledge Base",
    mimeType: "text/markdown",
    path: join(BIO_DIR, "knowledge.md"),
  },
  {
    uri: "bio://persona",
    name: "Persona",
    mimeType: "text/plain",
    path: join(BIO_DIR, "..", "Persona.rtf"),
  },
];

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    ...staticResources.map((r) => ({
      uri: r.uri,
      name: r.name,
      mimeType: r.mimeType,
    })),
    ...topics.map((t) => ({
      uri: `bio://source/${t.id}`,
      name: t.title,
      description: t.summary || undefined,
      mimeType: "text/markdown",
    })),
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  const uri = req.params.uri;
  const sRes = staticResources.find((r) => r.uri === uri);
  if (sRes) {
    const text = safeRead(sRes.path);
    if (text == null) throw new Error(`Resource not found on disk: ${sRes.path}`);
    return {
      contents: [{ uri, mimeType: sRes.mimeType, text }],
    };
  }
  const m = uri.match(/^bio:\/\/source\/(.+)$/);
  if (m) {
    const id = m[1];
    const t = topics.find((x) => x.id === id);
    if (!t) throw new Error(`Unknown bio source: ${id}`);
    const text = safeRead(t.path);
    if (text == null) throw new Error(`Resource not found on disk: ${t.path}`);
    return {
      contents: [{ uri, mimeType: "text/markdown", text }],
    };
  }
  throw new Error(`Unknown resource uri: ${uri}`);
});

// Tools --------------------------------------------------------------------

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "ask_and_bot",
      description:
        "Ask Yi Peng's live and.bot Q&A API (api.and.bot/ask). Uses RAG over Yi's full bio corpus and returns a natural-language answer. Use this for demos where you want the bot itself (not the raw files) to answer.",
      inputSchema: {
        type: "object",
        properties: {
          question: {
            type: "string",
            description: "Question to send to and.bot.",
          },
          max_tokens: {
            type: "number",
            description: "Max output tokens (1–4000). Default 1200.",
          },
        },
        required: ["question"],
      },
    },
    {
      name: "list_bio_topics",
      description:
        "List every curated topic document in Yi Peng's bio knowledge base (projects, interviews, theses, side explorations). Returns id + title + one-line summary for each.",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "get_bio_topic",
      description:
        "Return the full markdown text of one bio topic by id (ids come from list_bio_topics).",
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string", description: "Topic id, e.g. 'next-bio-and-bot'." },
        },
        required: ["id"],
      },
    },
    {
      name: "search_bio",
      description:
        "Keyword search across Yi Peng's resume, knowledge base, and all topic sources. Returns matching snippets with line numbers. Use before get_bio_topic to find which file to pull.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Substring to search for (case-insensitive)." },
          limit: { type: "number", description: "Max results. Default 10, max 30." },
        },
        required: ["query"],
      },
    },
    {
      name: "get_resume",
      description: "Return Yi Peng's resume. Defaults to English.",
      inputSchema: {
        type: "object",
        properties: {
          lang: { type: "string", enum: ["en", "zh"], description: "Language. Default 'en'." },
        },
      },
    },
    {
      name: "get_persona",
      description:
        "Return Yi Peng's out-of-work persona (hobbies, MBTI, personality cues). Useful for tone-matching in demos.",
      inputSchema: { type: "object", properties: {} },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const name = req.params.name;
  const args = (req.params.arguments ?? {}) as Record<string, unknown>;

  try {
    if (name === "ask_and_bot") {
      const question = String(args.question ?? "").trim();
      if (!question) throw new Error("`question` is required.");
      const maxTokens = Math.min(
        Math.max(Number(args.max_tokens ?? 1200) | 0, 1),
        4000,
      );
            const { text, meta } = await askAndBot(question, maxTokens);
      return {
        content: [
          { type: "text", text: text || "(empty response)" },
          { type: "text", text: `\n---\nmeta: ${JSON.stringify(meta)}` },
        ],
      };
    }

    if (name === "list_bio_topics") {
      const lines = topics.map(
        (t) => `- ${t.id} — ${t.title}${t.summary ? `\n    ${t.summary}` : ""}`,
      );
      return {
        content: [
          {
            type: "text",
            text: `# Bio topics (${topics.length})\n\n${lines.join("\n")}`,
          },
        ],
      };
    }

    if (name === "get_bio_topic") {
      const id = String(args.id ?? "").trim();
      const t = topics.find((x) => x.id === id);
      if (!t) throw new Error(`Unknown topic id: ${id}`);
      const text = safeRead(t.path);
      if (text == null) throw new Error(`File not found: ${t.path}`);
      return { content: [{ type: "text", text }] };
    }

    if (name === "search_bio") {
      const query = String(args.query ?? "").trim();
      if (!query) throw new Error("`query` is required.");
      const limit = Math.min(Math.max(Number(args.limit ?? 10) | 0, 1), 30);
      const hits = searchCorpus(query, topics, limit);
      if (hits.length === 0) {
        return {
          content: [{ type: "text", text: `No matches for "${query}".` }],
        };
      }
      const body = hits
        .map(
          (h, i) =>
            `## ${i + 1}. ${h.label} (line ${h.line})  —  id: ${h.source}\n${h.snippet}`,
        )
        .join("\n\n");
      return {
        content: [
          { type: "text", text: `Found ${hits.length} match(es):\n\n${body}` },
        ],
      };
    }

    if (name === "get_resume") {
      const lang = args.lang === "zh" ? "zh" : "en";
      const path =
        lang === "zh"
          ? join(BIO_DIR, "translation-zh.md")
          : join(BIO_DIR, "resume_en.md");
      const text = safeRead(path);
      if (text == null) throw new Error(`Resume not found: ${path}`);
      return { content: [{ type: "text", text }] };
    }

    if (name === "get_persona") {
      const text = safeRead(join(BIO_DIR, "..", "Persona.rtf"));
      if (text == null) throw new Error("Persona file not found.");
      return { content: [{ type: "text", text }] };
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (err: any) {
    return {
      isError: true,
      content: [{ type: "text", text: `Error: ${err?.message ?? String(err)}` }],
    };
  }
});

// Main ---------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `andbot MCP started · BIO_DIR=${BIO_DIR} · topics=${topics.length} · api=${AND_BOT_API}\n`,
  );
}

main().catch((e) => {
  process.stderr.write(`fatal: ${e?.stack ?? e}\n`);
  process.exit(1);
});

void basename; // keep import used if tree-shaken
