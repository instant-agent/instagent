# ChatPods — LLM-Powered Search & Recommendation System
> MYZY.AI | Mar 2024 – Jul 2025

## Summary
PENG built a hybrid retrieval search and recommendation system for ChatPods that substantially outperformed Spotify's traditional search within one month. The system combined LLM-powered deep content parsing with a novel "Digest Chunk" approach, processing 200K+ shows daily at ~1B tokens/day through the LLM pipeline.

## Research Foundation
PENG's recommendation system work was driven by three directional research areas:
- Long-form content recommendation
- Sparse user behavior signals
- Cold-start problems

Studied the internal architectures and evaluation frameworks of YouTube, TikTok, and Spotify recommendation systems — from internal documentation to published papers.

On ByteDance's recommendation system (also discussed in detail on Luanbooks podcast):
- Communicated with many early ByteDance team members
- Found that a major factor in short-video personalized recommendation effectiveness is real-time capture of short-term user behavior signals
- Core feature: completion rate (完播率), with real-time online reranking
- LLMs in this context mainly participate offline to optimize content understanding — similar to what PENG built

PENG's distinct exploration direction:
- For long-form content with sparse behavior and cold-start challenges: how to drive users to actively output preferences and express intent (Intention)
- Adding a highly compressed, refined, and information-dense Digest Chunk to better understand users' true needs
- This pattern is structurally closer to dating-like scenarios in data shape and structure

## Daily Pipeline Scale
- Processing 200K+ shows and items daily
- ~1B tokens per day input to the LLM pipeline; 10B+ tokens per day including ASR
- Users can import past subscription records and provide conversational preference answers, forming a bidirectional embedding relationship

## LLM's Role — Two Key Innovations

**1. Deep content parsing:**
- Replaces the old approach of matching on titles, tags, or messy show notes (often containing ads)
- Built a pipeline that reads full transcripts to extract structure, style, knowledge points, key people discussed
- Solves the problem: many show titles describe one thing, but actual content may only be 10% related to the title

**2. Digest Chunk:**
- Traditional recommendation relies on vector relationships (online or offline learning)
- LLMs can now also read actual language blocks — each episode and each user profile becomes a "digest"
- Per-episode digest chunk: ~1,000–1,500 tokens
- These digests can be concatenated while preserving traditional indexing, tags, and hierarchical relationships
- Compressed base content stored in both vector database and SQL

## Architecture: Hybrid Retrieval
- Supports both traditional database/vector retrieval AND full content-head reading
- The entire recall chain can achieve precision through different methods
- Final results optimized via semantic reranking
- This architecture allows traditional search and LLM-augmented search to complement each other

## Precision Matching Examples
- Granular needs: "podcasts about dating among students near Atlanta" — just tell ChatPods; Spotify cannot do this
- Timeliness: "Listen to the latest Golden State Warriors post-game commentary" — on Spotify, searching "Golden State Warriors" returns episodes from days ago; ChatPods returns the latest
- Atmosphere and sensory: "Before bed, female host, slow pace, about American Vietnam War history" — the system can surface this accurately

## Results
- Within one month of deploying this system, ChatPods substantially outperformed Spotify's traditional search in complex semantic search and real-time user intent matching

## Scale Advantage for Startups
- Podcast content volume is at a comfortable scale for a startup — unlike short video or Twitter's extreme update frequency
- Feasible to use top-tier LLMs for thorough tagging and structuring of the entire content base

## Analogy to Dating Market
- Dating products share a similar structural property: items don't update as frequently as short video or Twitter
- Item context can be long (like a podcast episode) — e.g., Bumble user bios are typically lengthy
- Future direction: allow content length to increase further, continuously extract factors from it
- This approach makes recommendation matching dimensions increasingly precise over time
