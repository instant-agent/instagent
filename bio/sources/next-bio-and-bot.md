# Next Bio: and.bot — Product Thesis & Research
> Yi Peng | Research & Product Thinking | 2024–2025

## Summary
⚠️ **Note: This document describes a product thesis and conceptual design — not shipped features. The use cases, modules, and architecture below are research-stage proposals and design explorations, not descriptions of existing functionality.**

Yi Peng authored "Next Bio: and.bot", a product thesis and research deck based on over a year of studying the LinkedIn Bio and link-in-bio ecosystem in the United States — interviewing creators, entrepreneurs, and platform founders, and extensively testing professional social tools across diverse expert networks. The core finding: the traditional Bio is broken by performative dynamics, and the next Bio is an autonomous personal bot. The central concept is "InterContext Compounding" (上下文复利) — a flywheel where high-quality input, high-frequency output, and high-value networking compound trust over time, powered by an autonomous agent runtime. The document proposes "and.bot" as a working concept: a personal bot that manages context across input, creation, and communication layers — replacing the cringe of LinkedIn/X with authentic, works-based professional networking. The working product is and.bot (Intercontext).

## The Problem: LinkedIn Cringe & Performative Social
- Elon Musk on LinkedIn: "People send me LinkedIn links sometimes, but the cringe level is so high that I just can't bring myself to use it, so I ask for the resume or bio to be emailed."
- Ian Zelbo: "Is there anything worse than LinkedIn?"
- Chinese social media users echo the same sentiment: "有些人会给我发LinkedIn链接，然鹅油腻度高爆表，太尬了"
- The past decade of social traffic has been dominated by performative games: chasing trends, flattery, arguments, hoarding, and content-washing
- The winners are those who perform best, not those with the most substance

## The Shift Already Happening
- **Build in public**: accumulating trust through visible process and commitment
- **Ask me anything**: building real connections through authentic responses
- **Podcast renaissance**: long-form content and deep relationships returning via RSS
- **New super-creators/developers**: Dan Koe (Twitter 2.5M, YouTube 500K, visual philosophy), Pieter Levels (Twitter 500K, $2M+/yr solo, Nomad List), Ali Abdaal (YouTube 6M, Twitter 1M, productivity/books/templates)
- All of these point toward one thing: **InterContext Compounding (上下文复利)**
- Context compounding accumulates trust — not quick performances on LinkedIn/X, not hoarding on Notion/Medium
- **"Stop Posturing, Start Compounding"**

## First Principles Thesis
An autonomous agent runtime — independent, concurrent, ultra-fast across internal and external context — that makes thinking, creating, and socializing less cringe and more genuine.
- 智能体独立、并发、极速的内外上下文Runtime，让思考、创作与社交不油腻、更走心

### Personal Context Framework
| Context Layer | Key Constraint | Agent Utility | Runtime |
|---|---|---|---|
| Information attended (Input) | Not enough time | Replace human — collect, denoise, distill | Local + connected most reliable |
| Information created (Output) | Bad timing, lack of channels, weak feedback | Inspire human — discover connections, motivate output | Edge-cloud hybrid |
| Human-to-human communication (Network) | Weak consistency, time distribution | Align humans — reach consensus | Mostly new online channels |

## Use Case 1 — Indie Hacker: Open/Indie Promo
[Conceptual scenario — not a shipped feature] One of four illustrated storyboard scenarios from the "and.bot" concept.
- Leo authorizes and.bot to access his ~/projects folder
- and.bot understands confidentiality needs, processes information in layers (reference/works/raw)
- Scans 12 information sources, compresses to 3 key points (Anthropic new model, a16z AI thesis, Sequoia AI 50)
- Discovers relevant Hacker News discussions and Twitter opportunities
- Converts private insights into public-safe tweet drafts
- Tweet gets 500+ likes, builds industry influence

## Use Case 2 — Design Freelancer: Tasteful Nudge/Meaningful Collabs
[Conceptual scenario — not a shipped feature]
- Mia authorizes and.bot to access her design folder
- and.bot scans 47 Figma files, 23 case study docs, 8 competitor analyses
- Discovery mode: frequently sees "user retention" and "first-time experience"
- Catalyzes structured output: suggests organizing a case study with Problem/Setup/Process/Result framework
- Extracts key information from case study docs, generates first drafts
- Inquiry dashboard: tracks incoming inquiries (1 pending reply, 4 passed)
- Mia responds to Sarah (Series A CPO), begins meaningful collaboration dialogue

## Use Case 3 — Analyst: Career Signaling
[Conceptual scenario — not a shipped feature]
- Kevin selectively authorizes three-tier information access
- and.bot converts confidential research into public-safe tweet drafts without exposing sensitive details
- Tweets gain 500+ likes, establishing industry thought leadership
- 3 entrepreneurs view private messaging requesting insights

## Use Case 4 — Solo Founder: Hands-Up to Hands-Off
[Conceptual scenario — not a shipped feature]
- Alice sees Leo's professional reply on Hacker News
- Alice sends initial requirements via and.bot
- and.bot guides structured questions to clarify needs (business context, technical challenges, collaboration format)
- Alice replies with details; and.bot auto-generates a structured brief and sends it to Leo
- Leo decides to engage, gets a paid consulting opportunity

## InterContext Compounding Flywheel
The core thesis diagram shows a flywheel with and.bot at the center, connecting four quadrants:

1. **High-Quality Input (高质量输入)** — Attention layer
   - Dan Koe: deep philosophy and psychology (Psychology & Flow)
   - Pieter Levels: digital nomad real pain points (Nomad Pain Points)
   - Ali Abdaal: books and productivity tool reviews (Books & Tools)
   - and.bot role: Capture & Filter (降噪与辅助收集)

2. **High-Frequency Output (高频/深度输出)** — Creation layer
   - Dan Koe: Visual Threads (视觉化寓义) & The Koe Letter
   - Pieter Levels: Build in Public (公开收入/代码) & rapid shipping
   - Ali Abdaal: Curated Videos (精述视频) & template sharing
   - and.bot role: Catalyze & Structure (框架生成与灵感催化)

3. **High-Value Network (高价值网络)** — Communication layer
   - Dan Koe: Modern Mastery Community (付费社群反馈)
   - Pieter Levels: Tech Twitter (即时反馈与验证)
   - Ali Abdaal: Audience as Students (学员需求反哺)
   - and.bot role: Connect & Defend (价值连接与防骚音)

4. **Compounding Feedback Loop** — the flywheel accelerates as context compounds across all three layers, accumulating trust rather than followers

## Module I — Tasteful Messaging Principles
[Product design proposal — not implemented]
Bot behavior is designed around personal taste-matching (人与自我、人与人的气味相投), with information actions constrained to three types:
- **Inspire** (启发)
- **Denoise** (降噪)
- **Invoke** (调用)

Key principles:
- No unsupervised Bot-to-Bot conversations displayed to users
- No fictional agent worlds or parallel-universe relationships
- Bot does not act as an independent entry point on social platforms
- Connects through Beeper/Matrix protocol and sandbox browsers, participating under authorization and instruction

## Module I — OAuth Creation & Permission Layers
[Product design proposal — not implemented]
Folder-as-Permission model for and.bot access control:

| Permission Layer | Object | Action |
|---|---|---|
| External (对外层) | Digital bio bot & MCP; rule/parameter config; sync to hardware, productivity tools, social platforms | Subscribe, collect, compress info, build material library |
| Works (作品层) | Folders/tags | Selective display, release career signals |
| Reference (参考层) | Folders/tags — subscribed accounts for browsing/invocation | Proactive suggestions, creative citations, idea catalysis |
| Raw (原始层) | Folders/tags | Classification & association of drafts/notes/fragments |
| Index (索引层) | Keywords, topics, tags, timestamps, change elements; Structural summaries, core viewpoints | Autonomous management of document/file/conversation paths and categories, synced to bot runtime |

## Module I — ProActions & Responses
[Product design proposal — not implemented]
Scheduled and reactive agent task definitions for and.bot:

### ProActions — Scheduled Agent Tasks
| Task | Trigger | Input | Output |
|---|---|---|---|
| Subscribe-collect-compress | Scheduled | RSS/X/Newsletter | New reference entries + summary + storage |
| Career signal opportunities | Scheduled | Community/forum hot posts | Opportunity push (topic + suggested angle) |
| File classification & association | New file/scheduled | Document content | Layer suggestions + association discovery |
| Question-prompted creation | Scheduled/triggered | Raw layer + reference layer | Questions + draft suggestions |

### Responses — Reactive Agent Tasks
| Task | Trigger | Input | Output |
|---|---|---|---|
| Respond to external inquiry | Someone asks via bio | Question | Answer based on works layer |
| Execute user command | User command | Natural language or GUI instruction | Execution result |

## Module II — Works Networking: Dense Growth
[GTM strategy proposal — not yet executed]
Build networks through works, not titles and resumes. (以作品建构网络，优于头衔履历)

Early-stage AI product PMF and PLG cannot follow traditional traffic funnels — instead, find high-density reactors for dense launch.

Three testing grounds proposed: from hundreds, to tens of thousands, to platform disruption.

## Dense-Starting with Hundreds of Bots
[GTM strategy proposal — not yet executed]
In specific regions and specific camps/communities — run several groups of three-digit-sized cohort trials + 1:1 high-density penetration launch. Observe whether high-quality networking forms. Collect and optimize derivative needs.

### Metrics
- **Interest**: passing = 20% sample loaded → essential = 50% loaded
- **Expectation**: average 30% of time in running state
- **Usage**: daily file state change count; token consumption level
- **Quality**: works layer public-facing desensitized analysis
- **Dense-start level** = Interest × Expectation × Usage × Quality

### Target Reactors (Communities)
- CS PhDs / AI researchers
- Treehacks candidates
- VC/Hub camps
- Top Workshops
- Industry Newsletter Followers

## Sourcing & Shipping via Kilos of Bots
[GTM strategy proposal — not yet executed]
In 2–3 types of sidehustlers/freelancers with career surplus and flexible time — thousands of bio bots become PoC bots, beginning self-organizing supply-matching models.

### Reason-to-Buy
- Self-directed career signaling — release and create your own opportunities
- Let ideas and works speak for you
- Flexibly team up through works, take on bigger projects

### How to Get Paid
- Pure Subscriptions (without model cost pass-through)
- No bot discovery platform → Big Company/Agency Recruiting MCP

## Disrupt LinkedIn/Patreon/Fiverr/GLG — Millions of Bots
[Long-term vision — not yet executed]
The ultimate vision: reach millions of bots in the tech-creator space, disrupting incumbent platforms.

## Leveraging Dissatisfaction
- LinkedIn is bad but still profitable — like users' frustration with Baidu Netdisk (百度网盘)
- Insist on reasonable open protocols for private domains — never charge by blocking access
- Never grow features that promote geo/AI cliches
- AI cannot manufacture meaningful, tasteful connections — it can only discover them
- First reach 1 million bots in the tech-creator domain as the scale tipping point

## Long Horizon Risks
- **Avoid the Pareto Effect**: do not build a proprietary discovery page early; leverage existing community nodes to add bot-to-bot relationships; build a decentralized network first
- **Creation layer thick vs. thin**: if it's about embedding controls into a CLI interface, users mostly create through conversational commands; is connecting various creation tools sufficient?

## Tech Proofs — System Architecture
[Proposed architecture — partially prototyped, not fully built]
Core tech modules validated with Claude Code for rapid early-form support.

**Architecture motto**: Desktop + IMs + Sandbox use → let context have depth, contact have immediacy

**Note**: The latest CUA (Computer Use Agent) bot pattern is a suitable prototype form.

### Functional Flow
```
Network ←→ and.bot ←→ User
         ↓              ↓
    Q&A/Filter    Complete context
    Opportunity    Works layer
    push/catalyze  Commands
```

### Electron App (Client-Side)
- Local file monitoring (chokidar)
- Local SQLite (index/storage)
- Local vector database (LanceDB)
- Agent runtime (Claude API)

### Cloud Adapters (Optional, On-Demand)
- Google Drive Adapter (OAuth token → local storage)
- Notion Adapter
- Dropbox Adapter

### Lightweight Cloud Services (Only When Necessary)
- Widget hosting (external-facing)
- Webhook receiver (Dropbox/GitHub)
- Query routing

## Tech Proofs — Agent Message Layer
[Proposed architecture — partially prototyped, not fully built]
### Agent Layer Architecture
```
and.bot
  ↓
Beeper / Matrix Bridge Layer
(Unified cross-platform message delivery)
  ↓
Agent Layer
- Listen to all inbound messages
- Understand intent
- Match knowledge base
- Draft reply
  ↓
Rules / Confirmation Layer
- Auto-send
- Wait for confirmation
```

## Raw Study — Nick Mersh (Songlink Co-founder)
Yi Peng conducted several creator/entrepreneur interviews in the US over the past year, forming the research basis for this thesis. Overall insight: the past link-in-bio software market had too low a barrier and was too competitive, trapped in creator-centrism and feature complexity. Bio is important context and user asset, but what is the ultimate value? Past mainstream answer: conversion — a better-display, better-close intermediary. Today's answer: next bio is a bot — it ultimately compounds context, gradually becoming the most personal Runtime.

- Co-founded the earliest BioLink product Songlink, responsible for commercialization and growth
- 2021: Linktree cash-acquired Songlink after it gained 1 million users in one year
- Songlink linked not just music but also large volumes of video/audio creators

## Raw Study — Charente Carr (YouTube Creator)
- 2024: grew from 100K to 450K YouTube subscribers
- Her bio contains 10+ conversion links
- Among various Links Bio tools, ultimately paid for Beacon
- Cross-domain creator spanning productivity, beauty, career consulting, and tech
- Fans geographically and typologically dispersed

## Raw Study — Case Kenny (Instagram/Podcast Creator)
- Gained 1M Instagram followers through Mindset quote cards
- Runs a mental-wellness Apple Top 20 podcast (under 20 minutes per episode)
- Has own newsletter and multiple bestselling books on building cognitive frameworks
- Uses links-in-bio products

## Raw Study — Rosie Nguyen / Jasmine Girl (Fanhouse Founder)
- 1.2M+ followers across X, Instagram, and TikTok
- 2020–2023: founded Fanhouse, backed by A16Z
- Fanhouse let fans pay for exclusive DMs and customized products from creators
- Differentiated from Patreon by creator type and content
- Reached ~$10M revenue (10% take rate)
- 2023: sold entirely to Passes, currently a platform with ~10M monthly web active users
