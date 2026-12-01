# Linkly AI — Existing Product (as of April 2026)
> Linkly AI | Local Search Engine for AI Agents | 2025–present

## Summary
Linkly AI is a local document search engine built specifically to let AI agents (Claude, ChatGPT, Cursor, Claude Code, Codex, Cherry Studio, etc.) semantically retrieve files from a user's computer without sending raw content to the cloud. Tagline: "Local Search Engine Built for AI Agents." It is shipped, downloadable, and on an active weekly release cadence. The product is NOT a link-in-bio tool (despite the name collision) — it is a Model-Context-Protocol (MCP) native retrieval layer over the user's local filesystem. The deck-stage "Linkly rebrand" discussion is about evolving THIS product into a context-aware "true Link" layer for professional identity; the sections below describe the product as it actually ships today.

## Core Capabilities (Shipped)
- Semantic document search across 100+ languages, including cross-language retrieval and fuzzy matching
- Supported file types: PDF, DOCX, HTML, Markdown, plain text, and images (OCR for PNG, JPG, BMP, WEBP in Chinese / English / Japanese / Latin)
- Indexing latency ~5 minutes for a typical local corpus
- Query responses under 0.5 seconds
- Document outline indexing enabling progressive-disclosure retrieval (a chunk can expand into its full section on demand)
- Four dedicated MCP tools exposed to AI agents
- CLI access alongside the MCP transport
- Data stays 100% on the local machine by default

## Target Users
- AI agent developers and heavy end-users of coding/writing agents
- Researchers with large local document archives (PDFs, notes, papers)
- Knowledge workers whose primary context lives in files, not SaaS
- Teams wanting AI assistance without uploading their corpus to a vendor

## Pricing & Distribution
- Distribution: "Download for Free" on linkly.ai — no pricing surfaced on the marketing page
- A Linkly AI Pro tier was announced on 2026-04-09 (v0.3.3) with early-bird pricing, but public SKUs are not listed
- Active on CLI, desktop tray (macOS + Windows)

## Integration Surface
- MCP-compatible AI platforms (Claude, Claude Code, Cursor, ChatGPT, Codex, Cherry Studio) via the Integrations settings page (v0.3.4, 2026-04-17)
- One-click CLI installer and Skills download for ingesting into AI clients
- AI Assistant Skills framework — "Linkly AI Skills" repository on GitHub at LinklyAI/linkly-ai-skills
- MCP remote/LAN access with authentication (v0.2.0, 2026-03-12)
- No direct Pixel / GA / CRM integrations — this is a retrieval tool, not a marketing tool

## Recent Release Cadence (2026 Q1–Q2)
- 2026-04-17 (v0.3.4): Integrations settings page; one-click installers for Claude Code / Cursor / Codex / Cherry Studio
- 2026-04-09 (v0.3.3): Directories from NAS and external drives; Pro tier announced with early-bird pricing
- 2026-04-02 (v0.3.2): Filename quick-indexing in seconds; Auto / Performance / Balanced / Power-Save modes
- 2026-03-31 (v0.3.1): OCR cost reduction, smarter handling of oversized images
- 2026-03-30 (v0.3.0): Library management — create, edit, delete libraries; library-scoped search via `@` syntax; document-type filtering
- 2026-03-21 (v0.2.4): Windows cold-start fix; tray icon fixes; better MCP onboarding docs
- 2026-03-19 (v0.2.3): OCR ~3× faster; auto-skips small icons and thumbnails
- 2026-03-19 (v0.2.2): Local OCR for PNG / JPG / BMP / WEBP (zh/en/ja/Latin)
- 2026-03-12 (v0.2.0): MCP remote & LAN access; CLI remote mode; integration guides for ChatGPT, Claude, Cursor
- 2026-03-10 (v0.1.11): Search result auto-deduplication (same filename + size merged)

## How Linkly's Current Product Maps to the Rebrand Thesis
In the rebrand thesis, today's Linkly occupies exactly one edge in the InterContext Compounding framework: **Input → Output**, the generic-file analogue to what Cursor does for code. The thesis is that Linkly already owns the hardest piece (local semantic retrieval with MCP + OCR + library scoping) and can "add a second edge" — either **Input → Network** (an `/ask` endpoint exposing the user's indexed context to others, i.e. a bot face) or **Output → Network** (tiered "Works / Reference / Raw" OAuth letting selected outputs become a public portfolio). Either edge converts a one-shot retrieval tool into a compounding personal-context product. The existing product ships every piece required to support both paths — the missing work is product surface, not infrastructure.

## Naming Collision Warning
There is an unrelated link-shortener product historically called "Linkly" in the URL-tracking space (UTM, Facebook Pixel, Google Analytics retargeting). That is NOT this product. "Linkly AI" / linkly.ai / LinklyAI is the local MCP document search engine described above. When Yi's deck or the and.bot corpus says "Linkly," it refers to this MCP product unless explicitly stated otherwise.

## Sources
- [Linkly AI homepage](https://linkly.ai/)
- [Linkly AI introduction docs](https://linkly.ai/docs/en/introduction)
- [Linkly AI changelog](https://linkly.ai/docs/en/changelog)
- [GitHub: LinklyAI/linkly-ai-skills](https://github.com/LinklyAI/linkly-ai-skills)
