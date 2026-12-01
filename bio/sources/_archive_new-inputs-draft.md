# MYZY.AI — Research & Product Detail

> Supplementary product research, user testing, industry interviews, and technical architecture

## Paper Sidebar MVP — Chrome Extension for Academic Reading

PENG proposed focusing the team's Chrome extension sidebar on web-based academic paper reading as the first MVP. The core insight: many top-traffic academic sites (like arXiv) support full in-browser reading — users don't need to download PDFs or enter databases. A sidebar that works directly on the web page is the most natural entry point.

### Target Scene: Paper to Quotation

- The MVP focused on the highest-effort, highest-value task for students: converting papers into usable quotations and citations
- This "Paper to Quotation" pipeline is the critical conversion that students spend the most time and energy on
- Unlike typical AI sidebar tools that just generate summaries or answer questions, this tool was designed around the reading process itself

### User Research

- Interviewed 10+ students across the US, from Alaska to San Diego
- Focused on understanding their needs around complex AI-powered paper tools
- Found two core needs for quality paper reading:
  - When users don't have time to dig deep: automate information extraction from the paper
  - When users are reading carefully: AI sidebar assists with "Highlight and Grab" — surfacing important content, preserving it for future citation use

### Product Differentiation

- Not a "skip reading and get a summary" tool — fundamentally different from typical sidebar extensions
- Designed to augment the actual reading experience, not replace it
- Optimized specifically for the Paper → Highlight → Grab → Citation workflow
- No other sidebar product on the market had optimized this specific workflow to this degree

### Market Research: Academic Web Traffic

- Researched the top US academic paper websites by web traffic volume
- Found that many sites, like arXiv, support full in-browser reading without PDF download
- This meant a web-native sidebar approach could cover a large portion of the academic reading market

### Campus Ecosystem Research

- Studied reading and research clubs within US universities
- Observed how students organize around academic reading and their daily communication patterns
- This informed the product's distribution strategy targeting campus communities

---

## ChatPods — Podcast MVP Targeting University-to-Workforce Transition

### Research Context

- PENG's interns were distributed across US East Coast, Midwest, and West Coast universities; he was continuously recruiting from these schools
- The team locked in ChatPods as the podcast product direction

### Market Thesis: Pure Incremental Users

- The podcast market already has many products; changing existing user behavior requires an extremely strong use case
- PENG identified the cohort transitioning from upper-level university to early career as a critical pure-incremental market
- Market data supported this: these users shift from heavy visual work (classes, writing papers) to work and commuting, making them more active audio content consumers

### 7-Day "Priority Use" Experiment Design

Users were segmented into four types:
- Active podcast listeners
- Neutral listeners
- Passive (rarely listen to podcasts)
- Never considered listening to podcasts

ChatPods MVP core features tested:
- Voice interaction
- Better recommendation engine
- Auto-generated summaries

The experiment ran in two phases over 7 days:

**Phase 1: Priority Use (Days 1–3)**
- Users were asked to use ChatPods first whenever they had the urge to listen to podcasts
- Metrics observed:
  - Product interaction tolerance and feature completion rate
  - Actual usage vs. pre-experiment survey baseline usage levels
  - If users stopped mid-experiment for any reason, they could switch back to their habitual apps

**Phase 2: Natural Use (Days 4–7)**
- The priority-use requirement was removed
- Observed whether users voluntarily continued using ChatPods
- Tracked which specific features they used organically

### Experiment Analysis

- Compared initial hypotheses against actual feature performance across both phases
- Analyzed usage distribution patterns across the four user types (active / neutral / passive / never-considered)
- This two-phase design isolated forced adoption behavior from genuine product-market fit signals

### ChatPods Testing Framework — Pre-Experiment Design

6 AI+podcast experience modules were being explored simultaneously; short-term it was hard to advance all at once — needed sharper focus.

**Scope and constraints:**
- Early product would touch at least 3 usage-depth tiers and 5–6 persona scenarios; needed to lock down the Feature × Persona intersection with highest value and sustainability
- Test build was the Mar 7–14 online version; duplex interaction, content recommendation, and search were not yet fully polished
- Some user dissatisfaction was expected; key focus was on user feedback about the overall product framework value
- This round was a pre-experiment before the final 100–200 sample experiment
- All participants were native English speakers or had been in English-speaking countries since primary/secondary school

**User segmentation — by podcast usage depth:**
- New users: started listening to podcasts within the past 2 months
- Zombie users: rarely use podcasts due to some barriers, but still interested
- Heavy users: previously averaged 6+ episodes per week
- Specific show/genre superfans

**User segmentation — by persona scenario:**
- Drivers (audio during commute)
- Exercise/housework audio companions
- Graduates / early-career professionals
- Information-dense collectors (research-oriented listeners)

**Innovation experience points tested:**
- App search
- Agent-powered recommendation
- Voice intro and playback control
- Subscription import and updates
- Single-episode conversation
- AI summary structure

**Evaluation framework (per user segment):**
- Word-of-mouth = Innovation Experience × User Feeling {Need Depth × Persona Scenario}
- At least 100–200 users across segmentation and persona combinations needed for reliable conclusions

**Key observation dimensions:**
- Blockers: the moment and scenario where user decides to abandon
- Frictions: experiences that feel awkward, hard to understand, or require adaptation
- Usage gap: reasons for difference between expected and actual podcast consumption
- Must-haves: features required for user to consider continued use
- Highlights: experiences with clearly elevated value

**One More Thing — Agent Thoughts Reactions:**
- Showed users the Agent's thinking process and its 5-episode personalized recommendations based on user behavior
- Informed users that the displayed thinking process was personalized for them
- Sought user feedback on expectations and ratings for this specific feature

### ChatPods Testing — Key Findings and Recommendations

**User-type differentiation:**
- The product framework created stronger differentiated perception and attraction for heavy users and zombie users
- Prerequisite: Setup must efficiently collect user preferences and accurately analyze them to deliver personalized search/recommendation experiences

**New-to-podcast users:**
- These users benchmark podcast against video and news reading efficiency
- Without a "hands and eyes busy" scenario (driving, exercising), attraction difficulty is actually higher
- For this group, start from their genuine interests and expertise areas; match with more granular topic/domain selections
- Let users first discover how rich the podcast world is, with a simpler and more usable experience
- Current user preference expression is too coarse-grained

**Agent behavior improvements needed:**
- After collecting personalized tags, must strengthen the Agent's ability to proactively align, collect feedback, and reflect in real-time

**Information-dense / domain-specific users:**
- For users with information-dense collection needs or specific domain interests, strengthen information feed and related recommendations
- Prioritize building personalized association recommendations from search and listening behavior into the product

**Users who find listening inefficient but AI-structured content efficient:**
- As long as voice mode can be kept off by default, the product can still provide clear value
- Surface more decision-making information in single-episode conversations and search recommendations to make value visible to these users

### ChatPods User Interview Question Framework

**Q1. Blockers — Moments that made you stop using the app**
- Prompt users to recall specific scenarios and interaction phenomena that caused them to stop

**Q2. Friction Points — Anything specific that bothered or distracted you**
- Drill into specific visual or interaction components within the product

**Q3. Expectation Gap — Clear negative experiences in existing use cases**
- Map against user's originally expected use scenarios and prior usage volume
- Clarify why the product failed to achieve substitution of their current apps

**Q4. Must-have Improvements — Changes needed for consistent use**
- Open-ended: let users describe in detail what their desired feature interaction experience looks like

**Q5. A New Idea: Agent Thought Transparency**
- "How about if it reveals the agent's thought behind these recommendations?"
- Three-layer probing design, using a simulated recommendation screenshot for each user:
  - Layer 1: "If there is a button to open the agent's thought records, would you feel more likely to chat with and curate the agent after reading those records?"
  - Layer 2: "How do you evaluate the recommendation match rate and its reasonability? If you open it right now, score from 5 (it's all for me) to 1 (what a shit)."
  - Layer 3: "What is the overall value if we show the agent's thoughts to you as a function?"

---

## Industry Expert Interviews — ChatPods & Podcast Market

### Paul Riismandel — Signal Hill President

- 11-year audio market researcher, former Stitcher executive
- Signal Hill's quarterly analysis and annual Audio Landscape are among the most authoritative market analyses in the industry

**First impression test:**
- Paul's first reaction seeing the homepage: "This thing has nothing to do with me." (No fresh account available for onboarding flow; deleting a prior account didn't actually remove it within 2–3 days — a bug)
- His expression conveyed genuine concern that the team didn't know what they were building

**In-car scenario discussion:**
- When PENG explained the primary scenario was in-car use, Paul immediately understood and agreed this is a massive scenario
- The key question: how well is it actually executed? And it cannot merely replicate past experiences (e.g., CarPlay just extends Apple Podcasts' existing experience)
- If in-car experience is done well, it's sufficient to drive growth — the user base is very large
- PENG cited Signal Hill's own research: 80% of in-car audio consumption is still broadcast radio, only 8% is podcasts, while podcasts already account for 30% of all audio consumption
- Paul agreed there is enormous unmet experience demand in this gap

**On why all new podcast players failed in the past decade:**
- Paul's view: every new podcast player in the last 10 years failed because they were either "built from some creator's starting point" or built by tech entrepreneurs who didn't truly understand the podcast domain
- The critical insight: deeply understanding the possibility of "behavior change" in consumers is key
- "Having a need" and "behavior can actually change" are two different concepts
- This aligned with PENG's experiment design of priority-use observation to test actual behavior change

### Megan Lazovick — Edison Research VP

- VP at Edison Research, one of the few senior female researchers in the industry
- Presented research on podcast fan communities at the conference
- Previously led GenZ research reports that were shared internally at MYZY.AI

**Intuitive product feedback:**
- Confirmed the biggest consumer problem is content discovery difficulty; ChatPods' design does help with this
- The interface would appeal to female users — not necessarily just male drivers
- Focused on whether the Agent can help creators and users truly connect and resonate; believes creator services should be built at the right time
- Help creators and users form communities: "If among three recommendations, one is something a friend is also listening to, I would definitely click that one"
  - Note from PENG: when building subscription import, consider letting users invite contacts to share shows + gift a certain number of episode transcriptions
- Found value in summaries of unlistened episodes
- "If a tool could help creators auto-reply to users: 'I talked about this in episode X, here's the link' — listeners would feel like they're having a conversation with the creator. That's a better search + community assistant"
- "If you can find one or a few independent podcasters to advocate for your platform, even just one success could drive the entire platform's growth"
- Continued using the product over the weekend; emailed PENG asking why her favorite new show wasn't included
- Introduced Edison's speech corpus technical analyst, suggesting potential collaboration on corpus analysis

**Gen Z deep dive with Megan:**
- Megan Lazovick was responsible for all Gen Z listening habit research in the US that year
- Both PENG and Megan agreed Gen Z is the most valuable user cohort
- Conducted in-depth discussions on this direction, including how fans and fan communities form

**Gen Z content landscape — core entry point for ChatPods launch:**
- Podcast recording and touring:
  - Evening bar podcast recordings as a format
  - Female podcasters from Atlanta doing nationwide tours
- Business podcasts for young audiences:
  - Shows like "The Best One Yet" that appeal to younger listeners
  - Story-driven formats that resonate more with young audiences
- Campus self-produced podcasts:
  - Example: USC (University of Southern California)
  - Networks of faculty and students creating their own podcast ecosystems
- Dating as a podcast category:
  - A niche but frequently discussed genre among Gen Z
  - Dating topics and even live on-air dating as a compelling audio content format
- These interviews informed how ChatPods should approach content recommendation for Gen Z users

---

## US Social Media & Content Network Research

### Key finding: SNS is fragmented but hasn't swallowed long-form content

- Among Top 50 US websites, 10+ are still independent long-form content sites
- Among Top 50 news media, the mode traffic share is 0.5–1% per outlet
- Pew Research: 60% of users still primarily use independent sites/apps
- Facebook's share of long-form content consumption has dropped significantly

### Why it matters — the long-form content thesis

- "Through texts, pixels or tones, you think, plan, and act, till a leap to be great"
- The internet scatters long-form content — it swamps, splits, and squeezes our attention
- This causes Informational FOMO: entropy (C. Shannon) and cognitive load (D. Kahneman) have fatigued users over decades
- This research underpinned the product direction: there is an unserved need to help users navigate and consume long-form content more effectively

---

## Podcast Market Research — Public Sharing (Luanbooks Episode 253)

PENG shared extensive US podcast research findings on Luanbooks (乱翻书) Episode 253: "2026播客市场乱预测，我们在美国挖掘的业界内幕" (Dec 18, 2025, 146 min).
- Links: [Xiaoyuzhou FM](https://www.xiaoyuzhoufm.com/episode/69442ff8038062bdbcac0d44) · [Podwise transcript](https://podwise.ai/dashboard/episodes/6494389)
- Hosts: 潘乱 (Pan Luan), 杨一 (Yang Yi / JustPod co-founder), 衣鹏 (Yi Peng)

**Key research insights PENG shared:**

Market structure:
- 80% of US podcast shows now call themselves "shows" rather than "podcasts" due to YouTube integration
- American podcast ecosystem has a "barbell structure": mega-hits and hobbyists, with middle-class creators barely surviving
- NPR's Planet Money data: ~40,000 downloads per episode needed for basic viability

Discovery crisis:
- Apple Podcasts and Spotify algorithms are nearly ineffective for content discovery
- YouTube dominates as the primary discovery platform for audio content

Business models:
- US CPM-based advertising differs fundamentally from Chinese sponsorship-driven approaches
- Chinese marketers undervalue programmatic audio advertising
- Membership subscriptions and live event monetization as alternative models

Video podcasts:
- Video distribution is "distribution compensation" rather than content upgrade
- Increasingly mandatory for survival rather than optional enhancement

AI and future:
- AI-generated podcast limitations and market positioning
- Rising barriers to entry make launching new shows significantly harder than 2018–2019
- American media institutions (NPR, NY Times) maintain stronger production infrastructure than Chinese counterparts

---

## ChatPods — LLM-Powered Search & Recommendation System

### Research foundation: long-content recommendation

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

### Core thesis

Optimizing podcast discovery (search + recommendation) was the most critical work after committing to the podcast direction. The approach: combining AI search, Agent, and traditional recommendation systems.

### Daily pipeline scale

- Processing 200K+ shows and items daily
- ~1B tokens per day input to the LLM pipeline; 10B+ tokens per day including ASR
- Users can import past subscription records and provide conversational preference answers, forming a bidirectional embedding relationship

### LLM's role — two key innovations

**1. Deep content parsing:**
- Replaces the old approach of matching on titles, tags, or messy show notes (often containing ads)
- Built a pipeline that reads full transcripts to extract structure, style, knowledge points, key people discussed
- Solves the problem: many show titles describe one thing, but actual content may only be 10% related to the title

**2. Digest Chunk (digest trunk):**
- Traditional recommendation relies on vector relationships (online or offline learning)
- LLMs can now also read actual language blocks — each episode and each user profile becomes a "digest"
- Per-episode digest chunk: ~1,000–1,500 tokens
- These digests can be concatenated while preserving traditional indexing, tags, and hierarchical relationships
- Compressed base content stored in both vector database and SQL

### Architecture: hybrid retrieval

- Supports both traditional database/vector retrieval AND full content-head reading
- The entire recall chain can achieve precision through different methods
- Final results optimized via semantic reranking
- This architecture allows traditional search and LLM-augmented search to complement each other

### Precision matching examples

- Granular needs: "podcasts about dating among students near Atlanta" — just tell ChatPods; Spotify cannot do this
- Timeliness: "Listen to the latest Golden State Warriors post-game commentary" — on Spotify, searching "Golden State Warriors" returns episodes from days ago; ChatPods returns the latest
- Atmosphere and sensory: "Before bed, female host, slow pace, about American Vietnam War history" — the system can surface this accurately

### Results

- Within one month of deploying this system, ChatPods substantially outperformed Spotify's traditional search in complex semantic search and real-time user intent matching

### Scale advantage for startups

- Podcast content volume is at a comfortable scale for a startup — unlike short video or Twitter's extreme update frequency
- Feasible to use top-tier LLMs for thorough tagging and structuring of the entire content base

### Analogy to dating market

- Dating products share a similar structural property: items don't update as frequently as short video or Twitter
- Item context can be long (like a podcast episode) — e.g., Bumble user bios are typically lengthy
- Future direction: allow content length to increase further, continuously extract factors from it
- This approach makes recommendation matching dimensions increasingly precise over time

---

## Personalized LLM — Technical Architecture (Full Detail)

Source: [WeChat article](https://mp.weixin.qq.com/s/zdH-9JXGWzGhG7sMyx9l2g) — core concepts and English-language corpus in this architecture were led by PENG.

### Why personalized LLM

- LLMs have surpassed human average on AI benchmarks and standardized exams due to massive data and algorithmic advantages
- LLMs already improve productivity in search and tools
- But broader scenarios remain underserved: stronger interaction with LLMs and building deeper emotional connections

### Definition: Four-in-One Dialogue Agent

A personalized LLM is a dialogue agent integrating four dimensions:
- **Knowledge**: open-domain knowledge dialogue with rich real-time knowledge
- **Personality**: controllable style for different users
- **Emotion**: empathy-building to enhance user experience
- **Memory**: fusion of long-term and short-term memory, remembering user preferences

Unlike traditional chatbots focused on casual chat or information Q&A, a personalized LLM must be simultaneously more human-like, provide productivity value, and deliver emotional value.

### Related research domains

- Knowledge-grounded dialogue
- Empathetic dialogue
- Long-term memory
- Persona consistency and style
- Open-domain QA
- Value alignment, safety, and bias handling
- Multi-modal dialogue
- All now conducted on LLM foundations

### Application: Tmall Genie

- First deployed on Tmall Genie smart speakers — the four-in-one dialogue significantly enhanced the smart speaker's intelligence
- Experimented with character replication: collaborated with comedian Niao Niao (鸟鸟) to create a digital avatar on Tmall Genie
- Analogy-based creation (a common technique in stand-up comedy) — users could converse with Niao Niao to spark creative inspiration

---

## Youth Cloud (少年云) — Brand Film

PENG produced an Apple-keynote-style brand film for Youth Cloud (少年云计划):
- [Bilibili: "这是我们年纪最小的产品经理们，来自祖国的山河湖海"](https://www.bilibili.com/video/BV1Bv4y1J7B2/)
- Published: April 12, 2023 on Alibaba Cloud's official Bilibili channel
- 15K+ views, ~10 minutes
- Content: showcases the Youth Cloud Learning Assistance Plan, which provided cloud computers to 60,000+ students across 20 underdeveloped regions in China
- Students and teachers became product managers themselves, shaping the technology
- Key improvements they drove: miniaturized computers, keyboards with lowercase letters, hexagonal collaboration tables replacing traditional rows

---

## Ray Dalio at Jianmian (见面) — Event Detail

Source: [Sohu: Full transcript and event coverage](https://www.sohu.com/a/224622152_130887)

- Date: February 28, 2018
- Duration: 120 minutes
- Format: Wallstreetcn's original "Jianmian" (见面) financial talk show, organized by PENG
- Dalio's return to China 34 years after his first visit in 1984; his book "Principles" was generating major buzz across Chinese finance, media, and tech circles

Key topics Dalio covered:
- Five-step evolution process: goals → problems → root cause diagnosis → solution design → implementation
- His biggest failure: incorrectly predicting a 1982 debt crisis, losing substantially — taught him humility and the importance of diverse perspectives
- Creative meritocracy: open and honest communication, understanding dissent, consensus decisions (~2/3 of people embrace this; ~1/3 struggle)
- Four economic forces: productivity, short-term debt cycles, long-term debt cycles, political factors
- Investment "Holy Grail": 15+ uncorrelated investment streams to optimize risk-adjusted returns

Notable quotes:
- "Failure is the most valuable experience"
- "Pain plus reflection equals progress"
- "Investors must possess the courage to bet against consensus — markets already reflect prevailing opinions in pricing"

Pre-event anticipation:
- Source: [China.com.cn coverage](http://news.china.com.cn/2018-02/03/content_50400872.htm)
- Dalio's China tour kicked off at CHAO Hotel, Beijing with an event titled "进化·原则：新算法、新物种、新进化" (Evolution · Principles: New Algorithms, New Species, New Evolution)
- Prominent attendees included Tsinghua professor Gao Xiqing, SOHO China chairman Pan Shiyi, Cheetah Mobile CEO Fu Sheng, Phoenix Finance chairman He Xin
- This was Dalio's first large-scale public event in China, timed with the Chinese publication of "Principles"
- Dalio's China connection dates back to 1984; Bridgewater registered private fund products in mainland China in 2018, among the first foreign private fund managers to do so
- The Jianmian event organized by PENG at Wallstreetcn was a highly anticipated part of this China tour

---

## Wallstreetcn — Product Leadership Detail

### Building the product and design team from scratch

- PENG assembled Wallstreetcn's first product and design team — his first time building a product organization
- Oversaw the App growing from ~100K DAU to 1M+ DAU
- Experienced the company's revenue journey from zero to ¥100M+

### Key lesson: all-weather, grounded empathy

**Challenge:** Financial data/information products differ from consumer e-commerce — many young PMs and designers were not actual users of the product themselves.

**PENG's approach:**
- Drove extensive user research through Hackathon-style exercises
- Had team members call users directly, conduct half-day field research in small groups, and produce Demo-level outputs within the same half-day
- Core goal: push the team to understand the market and think like traders

### Scaling beyond initial traction

After the product achieved initial traffic, PENG focused on:
- Strengthening community features and sense of community
- Building B-side data and tool services for institutional clients
- Brand building: growing a small-team product into one that could stand alongside global top-tier brands and command advertising premium

### Product scope and industry impact

- The app's newsfeed experience and architecture became the template for real-time financial news feeds in China
- The product was not just a media app — the App was one endpoint of a broader data and information system
- Handled diverse data formats, community products, and at one point trading products with direct system-level integration to top domestic and international financial institutions
- Overall product scope was broad: data, newsfeed, community, tools, and institutional services
