#!/usr/bin/env node
/**
 * Pre-warm Redis cache for all expandable bullet/role items.
 * Calls the bio-proxy worker /ask endpoint for each ticker,
 * which triggers: API call → Redis write → return JSON.
 *
 * Usage: node prewarm.mjs [--dry-run]
 */
const WORKER_URL = 'https://api.and.bot/ask';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_KEY = process.env.OPENROUTER_KEY;
const MODEL = 'anthropic/claude-sonnet-4.6';
// Cache writes need the worker's CACHE_ADMIN_KEY (visitors can only read).
import { readFileSync as _readKey } from 'fs';
import { homedir as _home } from 'os';
const CACHE_ADMIN_KEY = process.env.CACHE_ADMIN_KEY ||
  (() => { try { return _readKey(_home() + '/.andbot/cache-admin-key', 'utf8').trim(); } catch { return ''; } })();

const KNOWLEDGE_BASE = `# YI PENG — Extended Knowledge Base

## META
- Name: Yi Peng (衣鹏)
- Contact: +1 603-219-8020 · +86 186-1009-9064 · aiepeng@qq.com
- Tagline: Story · Spec · Syntax
- Current status: Open to opportunities — AI product, growth, content strategy

---

## ROLE: MYZY.AI
- Company: MYZY.AI (沐言智语)
- Title: Partner & Board Member
- Dates: Mar 2024 – Jul 2025
- Focus: Data curation, model capacity, US entry-strategy
- Funding: Hundreds of millions RMB from Gaorong, Monolith, Lanchi, and others

### BULLET: Creator Ramp
- Unlocked long-form and link-in-bio as target markets for US expansion
- Ran 3-month field research with 100+ creators and industry professionals in the US
- Analyzed video, newsletter, audio, and bio markets and ecosystems
- Designed seed-user MVPs tested in SF, LA, and Chicago
- Identified Creator Ramp as a key growth lever — creators in long-form audio/video as primary adoption vector

### BULLET: Industry Pros
- Aligned with top creator academy (e.g., Podcast Academy) and leading survey firms
- Built 200+ industry connections through events and direct outreach
- Leveraged relationships for market intelligence on the US creator economy

### BULLET: Seed MVP
- Ran quantitative tests on techpros & teens across SF, LA, and Chicago
- Designed unique testing methods to validate product-market fit
- Focused on tech professionals and young demographics

### BULLET: Dense Context
- Processed 1M+ hours of video and audio content
- Curated 200K sources, maintained 50K chunks/indices — ChatPods' daily workload
- Processed 1B+ daily tokens with cost-quality balance
- Ran SOTA model evaluations for different scales
- Improved TTS with 1M+ hours conversational audio; managed 100+ annotators

### BULLET: Multimodal Sense
- Full agentic pipeline: RSS / ASR / LLM / RAG / TTS / Terminal / Virtual Desktop
- Designed Relocate/Reformat/Recommend core AI capabilities
- Created end-to-end RSS/ASR/LLM/RAG/TTS/Agent workflows
- Optimized model-training pipelines for content understanding

### BULLET: Integrated Works
- Unified interface across product, ops, and content via Cursor, MCP, Claude Code
- Custom MCP + Cursor Workflow integrating crawler/sql/redis/search + cursor
- Enabled agentic demos, content generation, trend ops, user testing
- Collapsed multiple tools into single IDE-like interface for entire team

### AI Search & Recommendation (MYZY.AI)
- Initiated chunkenization strategy for podcast and mid-length video content understanding & discovery
- Optimized cold-start setup + semantic retrieval against sparse user behaviors
- Improved search/recommendation signals for long-form content indexing

### BULLET: Personalized LLM
- At Alibaba Group Intelligent Connectivity (Dec 2022 – Jan 2024)
- Co-initiated Qwen "Personalized LLM" for voice assistants, smart hardware, NPCs
- Launched "Niao Niao Fen Niao" (鸟鸟分鸟) — on-device AI comedian
- First personalized LLM + TTS + hardware integration; doubled interaction frequency/duration
- Drew billions RMB stock market inflows
- Curated 4GB high-quality post-training data, 200K+ SFT datasets

### BULLET: Toxic Alignment
- Created "100 Bottles of Poison" (给AI的100瓶毒药) — 150K-sample open dataset
- "Induction + Instruction" expert annotation methodology
- Improved cross-domain safety accuracy by 40%
- Top-ranked Chinese value alignment dataset, 20K+ downloads on ModelScope

### BULLET: Human Taste
- At Alibaba: enabled 14B Qwen to achieve CEFR English leveling
- Selected 4GB "speak like a human" English corpus; Agents constructed 200K+ CPT data
- Grammarly testing showed parity with GPT-4
- At Wallstreetcn: built 1.5–2M DAU global financial newsfeed with 200K RSS sources

### BULLET: Cost-Performance
- Orchestrated 15B+ daily tokens across fast-moving SOTA models
- Managed cost-quality balance at scale; evaluated all major model sizes and vendors
- Dynamic allocation as new models emerged (GPT-4, Claude, Qwen, etc.)

---

## ROLE: Alibaba Group — Intelligent Connectivity
- Title: AIGC Product Lead, Dec 2022 – Jan 2024
- 10-person product/eng/algo team; Strategic advisor to BG President
### DETAIL: Full Role
- Built 10-person team from scratch; co-initiated Qwen Personalized LLM
- Launched "Niao Niao Fen Niao": LLM+TTS+hardware, doubled interaction, billions RMB stock inflows
- 4GB post-training data, 200K+ SFT datasets; 14B model CEFR English leveling
- "100 Bottles of Poison" safety dataset; 40% cross-domain improvement
- Strategic assistant to BG President; engaged 30+ venture firms

---

## ROLE: Alibaba Cloud
- Title: Head of Comm & Social Growth, May 2020 – Nov 2022
- 10+ new biz at 0-1 stage, ¥10M+ annual budget
### BULLET: Code Splash
- 2021: beta cloud drive went #1 on App Store
- 2.7M new users; CAC < ¥0.7 (short video + invitation code)
- 100K paid members + 400K subscribers in 10-14 days
- Strategy: shifted 80% budget to product-user framework

### BULLET: Sharpen GTM
- Cloud PC launched to #1 trending despite shipping late; 40% new instance growth
- Qwen launch: post-delay momentum, beat rivals (#1 trending)

### BULLET: Top-Down Pitch
- At Wallstreetcn: Founded "Jianmian" conference with Ray Dalio, Howard Marks, Max Tegmark
- Creator network + native advertising; ~¥20M revenue + 5x ad growth; 100+ KOLs with publications, podcasts, subscriptions, and online courses

### BULLET: Kind Funnel
- Won Best AI/Edu sustainable project (CCF & UNESCO)
- "Youth Cloud" — Alibaba's largest tech public-interest brand; 0 to 200K campus users

### BULLET: Characterized Channel
- Voice actor became Douyin shorts star; 2.5M followers; 200M views viral clip
- Built owned-media around characterized personality + Tmall Genie AIoT

### DETAIL: Full Role
- 10+ BU communication; ¥10M+ budget; 2.5M+ social followers across Rednote/Douyin/Bilibili
- Shifted 80% budget to product-user framework ("experience exceeds expectations = word-of-mouth × growth")
- Cloud Drive: 2.7M users, #1, CAC <¥0.7, 100K+400K subscribers in 10 days
- Cloud PC: trending #1, single tech event + customer endorsement drove 40% new instances; Youth Cloud: CCF&UNESCO, 200K edu clients
- 200M people reached via viral short video content
- As assistant to Alibaba Tech PR GM: built key message/knowledge systems covering cloud/AI market evolution and structure; managed complex technical & public opinion crises

---

## ROLE: FinxOS
- Founder & CEO, Sep 2018 – Apr 2020
### DETAIL: Full Role
- Solved digital transformation challenges in equity & economic research: data fragmentation, visual interaction limitations, compliance requirements
- "BoltChart" financial viz mini-program + deep research editor; 20+ top analytic team as seed users
- ¥10M angel (Fusion Fund); shut down on TAM misfit

---

## ROLE: Wallstreetcn.com
- "Mobile Bloomberg for 100mn Chinese Investors"; VP & Board Member, Apr 2015 – Sep 2018
### DETAIL: Full Role
- 1.5–2M DAU newsfeed; Top 10 newsfeed over 10 overseas appstore; 30% non-Chinese traffic
- 30+ person team; newsfeed to community/tools/institutional services
- "Jianmian" conference: Ray Dalio, Howard Marks, Max Tegmark; premium brand sponsorships + creator monetization + native advertising model
- Built connections with PBOC (People's Bank of China), CSRC (China Securities Regulatory Commission), CAC (Cyberspace Administration); served as regulatory blue paper/research consultant multiple times
- Revenue ¥0 → ¥100M; 25%+ revenue from managed teams
- Backed by ByteDance, Haitong, CMC Capital

---

## ROLE: 21st Century Business Herald
- "Once China's WSJ"; Reporter → News Director, Mar 2009 – Apr 2015
### DETAIL: Full Role
- 30+ journalists across US/EU/China; front page & investigative desks
- Led mobile app + CMS digital transformation
- Awards: Tencent Media (2014), Southern Weekend Tribute (2012), Public Interest (2013)

---

## EDUCATION
### Sichuan International Studies University
- BA International Journalism 2009; Top 30/6,000 thesis; IELTS 7.0 sophomore year
### Peking University NSD
- Caijing Economics Fellowship 2013; 1 of 10 annual fellows; 3-month full-time economics

---

## SIDE HUSTLES
### BULLET: Go-Viral Research
- Translated Chris Anderson's "Infectious Generosity" into Chinese (2025)
### BULLET: Go-Global Studies
- Co-hosted Acquired-style deep dive in top tech podcast (Luanbooks, Nov 2025–present)
### BULLET: C9 Hackathon
- Coordinated product judges for nationwide AI hackathon (ModelScope/Alibaba)
### BULLET: Solo Accelerator
- Co-initiated first one-person company community in China (Honghub); 300 AI developer applications
### BULLET: AI Messaging
- Consultant for Qwen (Alibaba's frontier LLM) App & Glasses product marketing

---

## CROSS-CUTTING THEMES
### Journalism → Product → AI
Career: journalist (6yr) → financial media product exec (3yr) → fintech founder (1.5yr) → Alibaba AI/Cloud (3.5yr) → AI startup partner (1.5yr). Journalism drives deep user understanding and narrative-driven positioning.
### Dense Start > Cold Start
Growth philosophy: prove a product works for specific people, fast, with minimal spend. Examples: Cloud Drive (#1, CAC <¥0.7), Youth Cloud (0→200K via education), Jianmian (world-class speakers → native ad revenue).
### Story · Spec · Syntax
Working framework: Story (user insight), Spec (product architecture), Syntax (implementation — code, pipelines, tooling). Bridges PM, engineer, and storyteller.

## PERSONA — Outside Work
### Five Things That Can Be Done in a Lifetime
1. Watch a Steph Curry game
2. Go to theater and film festival
3. Hand-dripping and brewing coffee, roasting various beans
4. Eating spicy cuisine
5. Reading non-fictions

### Personality & Style
- MBTI: ENFJ (reformer, helper); occasionally tests as INTJ — slight variance in axis
- Lifetime host teams: Golden State Warriors; BVB09 (Borussia Dortmund)
- Hobbies: basketball, tennis, swimming, hiking, driving, cooking, surfing, guitar, sneakers, meditation, coffee
- Working style: Scrum, OKR, and Situational Leadership
- Self-awareness: sometimes overthinking; pays attention to priority, moderating conflict, and critical thinking. Avoids micromanagement. Struggles shifting from editor mode to founder mode.
- "I've always been the highest risk coordinator, so I tend to reverse the thinking."
- A little bit of radical truthfulness. Sometimes bends expressions, but most of the time tender.

### Mind Anchors
- "Principles" by Ray Dalio
- "Poor Charlie's Almanack" (穷宝典) by Charlie Munger
- "The Lessons of History" (历史的训诫) by Will Durant
- Han Shan (寒山) in legend and cultural symbols — once stayed in the East Asia Library at UC Berkeley for two days, researching Gary Snyder and how he met Han Shan, translated his work, and Han Shan's almost-a-century life in a cave that influenced American literature and the Beat Generation
- "The Platform Sutra of the Sixth Patriarch" (六祖坛经)

### Blended Blood
Blended from grandparents born in four different provinces: Guizhou, Sichuan, Chongqing, and Shandong. Family name Yi (衣) is extremely rare and originated from Shandong.

---

## LINKS — Works, Press & Public Content
When answering questions related to these topics, ALWAYS include the relevant link(s) as clickable markdown links.

### Personalized LLM — "Niao Niao Fen Niao"
- [QQ News: LLM Technology in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [Sohu: Alibaba Large Model Launch](https://www.sohu.com/a/663101444_130887)

### Toxic Alignment — CValues Dataset
- [ModelScope: CValues-Comparison Dataset (20K+ downloads)](https://modelscope.cn/datasets/iic/CValues-Comparison)

### Code Splash — Alibaba Cloud Drive
- [Sina Finance: Cloud Drive #1 Productivity App](https://finance.sina.cn/tech/2021-03-24/detail-ikknscsk0832987.d.html)

### Sharpen GTM — Cloud PC & Qwen
- [Bilibili: Cloud PC Benchmark Video (657K views)](https://www.bilibili.com/video/BV12d4y1c7zG/)
- [Sohu: Qwen Large Model Launch](https://www.sohu.com/a/663101444_130887)

### Top-Down Pitch — Jianmian Conference
- [YouTube: Ray Dalio at Jianmian](https://youtu.be/gFlCV5wL5e8?si=e_bVAoKf1JqMS7Ay)
- [SCMP: Ray Dalio "Rock Star" in China](https://www.scmp.com/news/china/economy/article/2135415/us-billionaire-investor-treated-rock-star-china-clue-its-not)
- [Caixin: Why Dalio Is a Rock Star in China](https://www.caixinglobal.com/2018-03-09/why-is-us-hedge-fund-manager-treated-like-a-rock-star-in-china-101219223.html)
- [Wallstreetcn: Howard Marks at Jianmian](https://wallstreetcn.com/articles/3525909)
- [YouTube: Max Tegmark — Life 3.0 at Jianmian](https://www.youtube.com/watch?v=m-dltdR8908)

### Kind Funnel — Youth Cloud
- [Bilibili: Youth Cloud Video (442K views)](https://www.bilibili.com/video/BV1hG411A7E4/)

### Characterized Channel
- [Douyin: Viral Clip (200M views)](https://www.douyin.com/jingxuan?modal_id=7251937638402379069)

### Go-Viral Research — Infectious Generosity
- [Beijing News: Book Feature](https://m.bjnews.com.cn/detail/1771156910169043.html)

### Go-Global Studies — Luanbooks Podcast
- [Xiaoyuzhou FM: ByteDance Globalization (112 min)](https://www.xiaoyuzhoufm.com/episode/698f0fda66e2c303775a7903)

### Solo Accelerator — Honghub
- [WeChat: Opening Day 10-Hour Podcast](https://mp.weixin.qq.com/s/erl4pfl7zU8FDG93C2G43A)
- [Sohu: Honghub Overview](https://www.sohu.com/a/934234695_121893989)
- [Substack: Honghub Opening Declaration](https://east8.substack.com/p/honghub)

### Creator Ramp — US Research
- [Feishu: Link-in-Bio Research Wiki](https://my.feishu.cn/wiki/BH3dw5SvGiAkaOkmAdBctWLNn2b)

---

## EXTERNAL SOURCES — Detailed Content from Links

### SOURCE: Personalized LLM — "Niao Niao Fen Niao" (鸟鸟分鸟)
Co-initiated Qwen's "Personalized LLM" direction at Alibaba, leading to the first product combining personalized LLM + TTS + hardware integration. On April 4, 2023, comedian Niao Niao unveiled an AI persona integrated into Alibaba's Tmall Genie smart speaker. The AI mimics his "speech patterns, vocal characteristics, and comedic style," functioning as a digital proxy capable of multi-turn conversations. Collaboration between Tmall Genie team and DAMO Academy; trained over 15 days. Alibaba stated "personalized large language models constitute an important exploration direction." Meanwhile, Baidu released models one month earlier but CEO's GTM speech was a disaster in the stock market — they lacked real-time vivid use cases. Market impact: Hengxuan Tech and Fenda Tech hit daily limit-up; Allwinner surged 16%; audio stocks gained 3-7%; drew billions of RMB in stock inflows for Alibaba. "Niao Niao" served as the advance scout for Alibaba's full large model launch. Timeline: Apr 4 prototype demo → Apr 11 Alibaba Cloud Summit official Qwen unveiling → Apr 18 industry-specific models. Curated 4GB+ post-training data with multiple rounds of experiments to test optimal timing for personalized/characterized abilities. Created 200K+ SFT datasets via annotation and synthesis. Adopted across voice assistants, smart hardware, and NPCs across Alibaba.

### SOURCE: CValues-Comparison Dataset (Toxic Alignment)
Originated the CValues-Comparison dataset, a top-ranked Chinese value alignment dataset for LLM safety. The project used an "Induction + Instruction" expert annotation methodology to improve cross-domain safety accuracy by 40%. Full name: CValues-Comparison 中文大模型价值观比较数据集. 145K+ value comparison samples with structured triplets (prompts, positive responses, negative responses). 20,927 downloads on ModelScope (top-ranked Chinese value alignment dataset). Paper: "CVALUES: Measuring the Values of Chinese LLMs from Safety to Responsibility" (arXiv:2307.09705). Response categories: refusal with positive suggestions, refusal-focused, and risky responses. Applications: SFT for safety, reward model training/evaluation, automated safety assessment via MCQ construction. Format: JSONL with five fields (prompt, pos_resp, neg_resp, pos_type, neg_type). License: Apache 2.0. Creator: Tongyi Lab. Expert-in-the-loop approach: domain experts designed adversarial prompts (induction), then provided instructional corrections.

### SOURCE: Alibaba Cloud Drive Launch (Code Splash)
Led the growth strategy for Alibaba Cloud Drive's public beta. He owned the only budget for the team — they had no marketing or growth budget, and he was the only supporting partner with resources. He helped set up a timeline to amplify potential users' hunger and multiply dissatisfaction toward existing players. Public beta began March 22, 2021. Defining feature: unlimited upload/download speeds regardless of premium or free tier. Within one day: #1 on both Xiaomi and Apple app store charts. By March 24: #1 in productivity categories; downloads exceeded combined totals of five competing cloud storage products. Growth entirely organic: no paid app store keyword advertising. Promotional codes offering 500GB circulated through Douban and Xiaohongshu. Strategy: shifted 80% budget from traditional media buying to product-user framework. One year later, he suggested setting storage capacity 4x larger than Baidu Drive (the largest), giving freemium users confidence in long-term development. Result: very high take rate from freemium users, ARPU several times higher than existing competitors. 2.7M new users, CAC < ¥0.7, 100K paid members + 400K subscribers in 10-14 days.

### SOURCE: Cloud PC & Qwen Launch (Sharpen GTM)
Managed GTM strategy for products that shipped late but still beat rivals to trending #1 — proving that "when product ships late, sharpen the GTM knife — turn the delay into anticipation energy." Cloud PC: launched to #1 trending on Douyin and Weibo; single tech event + customer endorsement drove 40% new instance growth. Bilibili video by 电丸科技AK: "跑分世界第一的电脑 竟然是一台笔记本" (657K views). Qwen launch: managed release cadence to achieve post-delay momentum. The "Niao Niao Fen Niao" AI comedian served as the advance scout for the full model unveiling. Strategy coordinated across social media, press, and product demo events. Focus on creating concentrated moments of impact rather than sustained campaigns.

### SOURCE: Ray Dalio at "Jianmian" (Top-Down Pitch)
Founded the "Jianmian" (见面) conference series at Wallstreetcn — a new spoken format combining intellectual prestige with commercial scale. Major gala event in Shanghai: the debut of the theater financial talk show. Dalio unveiled the unpublished part of his book (economics and investing sections — still unreleased seven years later). Under his request, at the Mercedes-Benz Arena in Shanghai, Dalio felt the venue was a great concert studio and was excited to share these principles globally for the first time. "Took to the stage like a rock star" (South China Morning Post). Bridgewater manages ~US$160B. Dalio's 40-year China connection: first visited 1984 invited by CITIC; in 1989 donated to support 7-member team designing China's stock market (including Wang Boming). Event kicked off by a documentary he produced — 5 minutes highlighting Dalio's family's story with a Chinese friend. Chinese "Principles" had just hit bookstores, creating massive buzz among bankers and finance professionals.

### SOURCE: Howard Marks at "Jianmian" (Top-Down Pitch)
May 8, 2019, Shanghai, CEIBS. 700+ investors. Co-Chairman of Oaktree Capital, "Wall Street's most respected opinion leader." Predicted 2000 tech crash and 2008 financial crisis through his "Investment Memos." Discussed cycle mastery and his book "Cycles." Core insight: "Most positive developments eventually become overdeveloped, then self-correct." Two critical tasks: (1) asset selection, (2) cycle positioning. Bull market progression: improving fundamentals → rising profits → selective positive media → FOMO. Four prominent Chinese panelists: Chen Guangming (Ruiyuan Fund), Li Xunlei (Zhongtai Securities Chief Economist), Chen Jieping (CEIBS Professor), Song Lianjing (Taihejinghe Capital).

### SOURCE: Max Tegmark at "Jianmian" (Top-Down Pitch)
Event: "见面 X 生命3.0 — 洞悉未来的全景视角" (Jianmian × Life 3.0). Even after leaving Wallstreetcn, he still volunteered to invite panelists and set up the agenda and stage effects. Max Tegmark: MIT professor, AI researcher, author of "Life 3.0: Being Human in the Age of Artificial Intelligence." Topic: "How to get empowered not overpowered, by AI?" Co-panelists: Hao Jingfang (郝景芳, Hugo Award-winning sci-fi author), Wang Huai (王淮, Linear Capital founder), Yan Yan (阎焱, SAIF Partners founding managing partner), Wu Chen (吴晨, Economist Business Review editor-in-chief). Jointly debated the bright and dark sides of AI and human society.

### SOURCE: Youth Cloud 少年云计划 (Kind Funnel)
Created "Youth Cloud" (少年云计划), Alibaba Group's largest tech public-interest brand. In the beginning, he sketched out three slides. The Alibaba Group CEO, Daniel Zhang, accepted the original idea during a senior meeting. The first slide featured a historic photo of President Deng Xiaoping standing behind a primary school student with an outdated computer — the famous "计算机应该从娃娃抓起" (Computer education should start from childhood) moment. Grew from 0 to 200K campus users. Philosophy: "kind funnel" — social good as a growth lever for commercial adoption, converting education clients into the B-side ecosystem. CCF & UNESCO awarded it Best AI/Edu sustainable project. Bilibili video by 极客湾Geekerwan (5.12M followers), 442K views: "我给乡村小学生上了一堂AI课！" — teaching rural children computer skills using cloud infrastructure.

### SOURCE: "Infectious Generosity" Translation (Go-Viral Research)
Book: "Infectious Generosity" → Chinese title 《慷慨》 by Chris Anderson (TED Global Chairman). Translator. Publisher: China CITIC Press Group. Release: January 2026. When he founded the Jianmian talk show in 2018, he imitated and imported the TED talk show's standard of process — he wanted to show respect to Chris Anderson and the most successful conference team. This translation also connects him with more categories of creators worldwide. Beijing News feature, Feb 15, 2026: "善意'刷屏'的背后：慷慨行为是如何'传染'的？" Core thesis: generosity as the ultimate idea worth spreading — capable of creating ripple effects that transform society. Key themes: generosity as biological instinct needing reinforcement, internet's dual potential for kindness or toxicity, AI inheriting biases from training data, individual compassion triggering widespread impact.

### SOURCE: Luanbooks Podcast (Go-Global Studies)
Co-hosts an Acquired-style deep dive series on Luanbooks (乱翻书), a top Chinese tech and business podcast (Nov 2025 – present). Episode: "被遗忘的全球化：头条模式在印度美国日本 | 字节跳动 第4集" (112 min). Examines ByteDance's 2017-2020 international expansion — the "globalization triple defeat." Helo (India): text-based social platform achieving rapid growth, second only to TikTok, but failed due to geopolitics and insufficient internal momentum. TopBuzz (US) and BuzzVideo (Japan) also covered. ByteDance's 2017 overseas framework: 150M DAU across 14 countries. India's Jio wireless revolution creating sudden user growth. Key insight: successful globalization requires understanding global resource combinations and timing, not just replicating domestic models. Text-based social struggled internationally vs video. Team integration challenges between Chinese HQ and local offices.

### SOURCE: Honghub 鸿鹄汇 Opening (Solo Accelerator)
Co-initiated Honghub (鸿鹄汇), China's first OPC (one-person company) acceleration incubator. He initiated the notion of the community and the RWA standard for solo founders application. He doesn't have equity or a full-time position — he is an evangelist and warm-hearted core member. This practice gained him in-depth demand from AI builders, especially undergraduates and young engineers. Also found connections with Singapore and the Middle East. Hangzhou, 1,200 sqm. Founded by Zou Ling (邹凌, 13yr VC veteran). Launched Sep 11, 2025. $50K startup capital per project, no equity required. 500+ applications, 10+ projects in residence. CCTV reported on how solo founders generate income, trending topic on Weibo multiple times. Jan 2026: released OPC-OS for 30 projects. He organized the opening-day 10-hour podcast marathon with 200+ attendees. Four sessions: AI+Emotion (host: 知行小酒馆), Voice+AI (host: 三五环/半拿铁), AI+Creativity (host: 井户端会议), AI+Finance (host: 墙裂坛). Key insights: "AI shrank one team from 20+ to 5 people, dev cycles cut 50%." "Good AI should proactively bring complete solutions to users." "In AI companion market, it's an IP war not an algorithm war." Philosophy: Personal insight × AI synergy leverage = Enterprise value. "天人机合一" (heaven-human-machine integration).

### SOURCE: US Creator Economy Interviews — Link-in-Bio & Social Network Research
Conducted 100+ in-depth interviews in the US for creator economy / link-in-bio product research. Key interview subjects and findings:

**Nick Mersh (Songlink co-founder):** Songlink was one of the earliest bio-link products, born at a hackathon. Nick drove growth via hundreds of daily automated DMs to artists, pitching free smart links. Built API partnerships with SoundCloud, YouTube. Monetized with "Pretty Links" ($2.99 custom URLs like song.link/SnoopDogg), revenue exceeded $100K. Evolved into micro-website for artists (merch, tickets, analytics). Undercut Linkfire. Reached 1M users in first year. Expanded to podcasters — podcast creators had ~40% higher conversion than music artists due to longer listener time. Bootstrapped, no funding. Linktree acquired Songlink in 2021 (full cash exit). Nick's current insight: link aggregators are now saturated, artists want to return to individual links because cluttered Linktree pages drive lower click-through. The next solution needs to feel "present" — capturing the creator's current moment. AI could aggregate community messages and assets into a net-new experience. Nick is building an AI co-founder LLM trained on project knowledge.

**Charente Carr (YouTube creator, 100K→450K in 2024):** Multi-platform creator across YouTube, TikTok, Instagram, Snapchat, Clapper, Fanbase. Runs 4+ businesses solo. Stopped using Linktree, switched to Beacons AI ($30/month) which provides analytics, email sequences, newsletters, media calculator, media kit, store, memberships, courses, booking, W-9 info. Beacons staff personally onboard creators. Uses Beeper app to aggregate all IMs (LinkedIn, WhatsApp, Instagram, Facebook, iMessage) in one place — "game changer." Biggest unmet need: automated alert when engagement rate drops below threshold. Brands require ~4% engagement rate but no tool helps creators track this across platforms. Manages all platform notifications manually. Runs two phones (personal + business). No assistant — "me and AI."

**Case Kenny (Instagram 1M+, Apple Top-20 mindset podcast):** Built following through Instagram mindset story cards (golden quotes). Uses Hoo.bee for link-in-bio — chose it purely for design and load speed. Lists phone number publicly for fan messages. #1 fan request: "Which episode covers this issue?" Tried chatbots but abandoned — couldn't get the voice right. Wants AI "assistant" (not imitating his voice) that scans all content and retrieves relevant episodes/chapters. Prefers pointing fans to content rather than direct answers — drives book sales, podcast subscriptions, phone number collection. Sees it as marketing funnel. Cautious about ManyChat due to Instagram platform risk (shadow banning). Only reaches ~5% of 1M followers on Instagram organically; diversifies to newsletter/SMS/broadcast channel to reach ~40%.

**Rosie Nguyen / Jasmine Girl (Fanhouse founder, 1.2M followers):** Co-founded Fanhouse (a16z-backed), subscription platform for creators. Hard truth: 90% of Fanhouse creators were women (sexy content) — only two verticals converted to paid: sexy women and podcasters. Generated ~$10M annual revenue (10% take rate) but VCs didn't see billion-dollar trajectory; sold to Passes in 2023. Short-form (TikTok) follower worth ~1/10 of Instagram follower. Creator shelf life on TikTok: 2-3 years vs. 7 years on YouTube. Brand deals have dried up significantly. Key insight: "You can't make the creators pay. You have to make the fans pay." DMs and personalized one-off content drove more revenue than subscriptions. Text/knowledge-based creators (Twitter, newsletters) are underserved but have devoted audiences with longer shelf life. Beacons struggled with subscription revenue because creators won't pay for tools.

**Additional US In-Depth Interview Subjects (selected from 100+):**
- Adam Sachs — SVP managing podcast content at SXM (SiriusXM), President of COCO TEAM
- Erika Velazquez — VP of Brand at Morning Brew
- Joy Cho — one of Pinterest's most famous accounts, 15M followers, named in Time's 30 Most Influential People on the Internet
- Amelia Coomber — Chief Data Analyst & CMO at Podscribe (podcast attribution & measurement platform)
- Adeel — CEO and on-camera host of Coolkicks YouTube Channel (largest sneaker brand in the US), 4.4M+ followers across Instagram and Snapchat
- Morgan Lavoie — Managing Editor & COO of MoneyNews Network (NYC-based podcast network)
- Alexis Gay — full-time standup comedian who came from tech, former Director of Creators at Patreon
- Paul Riismandel — President of Signal Hill, 11-year audio market researcher, former Stitcher executive; Signal's quarterly reports and annual Audio Landscape are among the industry's most authoritative market analyses
- Tom Webster — Partner at Sound Profitable; 25 years of experience, architect of three of the most authoritative audio market data research frameworks in the US
- Megan Lazovick — VP at Edison Research (leading audio/media research firm)
- Christy Mirabal — President of The Podcast Academy (TPA)
- Lindsay Graham — legendary history/true crime podcast host`;

// All 27 expandable tickers from the HTML
const TICKERS = [
  // User Research & Testing
  'Creator Ramp',
  'Industry Pros',
  'Seed MVP',
  // Agent In/Out
  'Dense Context',
  'Multimodal Sense',
  'Integrated Works',
  // Post-Training & Evaluation
  'Personalized LLM',
  'Toxic Alignment',
  'Human Taste',
  'Cost-Performance',
  // Growth
  'Code Splash',
  'Sharpen GTM',
  'Top-Down Pitch',
  'Kind Funnel',
  'Characterized Channel',
  // Roles
  'MYZY.AI',
  'Alibaba Group — Intelligent Connectivity',
  'Alibaba Cloud',
  'FinxOS',
  'Wallstreetcn.com',
  '21st Century Business Herald',
  'Education',
  // Side Hustles
  'Go-Viral Research',
  'Go-Global Studies',
  'C9 Hackathon',
  'Solo Accelerator',
  'AI Messaging',
];

function buildSystemPrompt(ticker, lang) {
  if (lang === 'zh') {
    return `You are Peng & Bot (衣鹏及Bot).

TASK: 用户点击了「${ticker}」。这是简历上的一个条目，用户已经看到了它的标题和一句话摘要。你的任务是展开讲述**他是怎么做到的**——方法、场景、关键决策——而不是重复摘要里已有的信息。

STYLE:
- 第三人称。省略主语或用代词（他/其），不要反复出现"衣鹏"。
- 必须用中文回复。英文人名、公司名、产品名、技术术语保留英文原文。
- 加粗 **关键术语、数字、人名** 以便浏览。
- 只使用两级无序列表（短横"-"）。不用编号列表、标题、分节标签。不在列表之外写开头或结尾句。
- 目标 80–120 字。精炼但有场景感——用一两个具体细节让读者"看见"当时发生了什么。
- 聚焦 HOW-TO：他做了什么具体决策、用了什么方法、在什么场景下推动的。不要重复条目标题和摘要中已出现的数字和结论。
- 避免自我吹嘘和评价性形容词。让场景和方法本身说话。
- 引用媒体报道时，使用 markdown 超链接。优先使用 SOURCES 部分的 URL。
- 只陈述参考材料中的事实。绝不捏造。
- 如果没有找到详情，回复"暂无更多详情。"

REFERENCE MATERIAL:
"""
${KNOWLEDGE_BASE}
"""
`;
  }
  return `You are Peng & Bot (衣鹏及Bot).

TASK: The user clicked "${ticker}". They already see its title and one-line summary on the page. Your job is to expand on **how he pulled it off** — the method, the scene, the key decisions — NOT to repeat what the summary already says.

STYLE:
- Third person. Omit the subject when possible or use pronouns (he/his). Never repeat "PENG" or "Yi Peng" as subject.
- Always reply in English.
- Bold **key terms, numbers, names** for scannability.
- Use ONLY two levels of unordered bullets (dash "-"). No numbered lists, headers, or section labels. No sentences outside bullets.
- Aim for 80–120 words. Tight but vivid — one or two specific details that let the reader "see" what happened.
- Focus on HOW-TO: what specific decision was made, what method was used, what scene it happened in. Do NOT repeat the numbers and conclusions already in the bullet summary.
- No self-glorifying language or evaluative adjectives. Let the scene and method speak.
- When referencing media, include a markdown hyperlink. Use URLs from the SOURCES section if available.
- Only state facts from the reference material. Never fabricate.
- If no detail found, say "No additional detail available for this item."

REFERENCE MATERIAL:
"""
${KNOWLEDGE_BASE}
"""
`;
}

const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');
const LANG = process.argv.includes('--zh') ? 'zh' : 'en';
const DELAY_MS = 10000; // 10s between calls to avoid rate limits

// --only "FinxOS,Education,..." to retry specific tickers
const onlyIdx = process.argv.indexOf('--only');
const ONLY = onlyIdx !== -1 && process.argv[onlyIdx + 1]
  ? new Set(process.argv[onlyIdx + 1].split(',').map(s => s.trim()))
  : null;

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function callOpenRouter(ticker) {
  const sysMsg = { role: 'system', content: buildSystemPrompt(ticker, LANG) };
  const userMsg = LANG === 'zh'
    ? { role: 'user', content: `展开讲述：${ticker}。详细说明做了什么、成果和背景。` }
    : { role: 'user', content: `Expand on: ${ticker}. Give more detail on what was done, the outcomes, and context.` };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  const res = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENROUTER_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [sysMsg, userMsg],
      max_tokens: 2000,
    }),
    signal: controller.signal,
  });
  clearTimeout(timer);

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  }

  const json = await res.json();
  const text = json.choices?.[0]?.message?.content || '';
  return text;
}

async function writeToCache(ticker, text) {
  const cacheKey = LANG === 'zh' ? ticker + '_zh' : ticker;
  const payload = {
    messages: [{ role: 'user', content: 'cached' }],
    max_tokens: 1,
    cache_key: cacheKey,
    force: true,
    prefill_cache: text,
  };

  const res = await fetch(WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-key': CACHE_ADMIN_KEY },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Cache write failed: ${res.status} ${t.slice(0, 200)}`);
  }
  return res.json();
}

async function main() {
  console.log(`Pre-warming ${TICKERS.length} expand responses (lang=${LANG})...\n`);

  const failed = [];
  let cached = 0, fresh = 0;

  for (let i = 0; i < TICKERS.length; i++) {
    const ticker = TICKERS[i];
    const tag = `[${i + 1}/${TICKERS.length}]`;

    // Skip if --only is set and this ticker isn't in the list
    if (ONLY && !ONLY.has(ticker)) {
      continue;
    }

    if (DRY_RUN) {
      const key = ticker.toLowerCase().replace(/\s+/g, '-');
      console.log(`${tag} [DRY RUN] Would call API for: ${ticker} (cache_key: ${key})`);
      continue;
    }

    try {
      // Step 1: Generate via OpenRouter (Sonnet 4.6)
      console.log(`${tag} Generating: ${ticker}...`);
      const text = await callOpenRouter(ticker);
      if (!text) throw new Error('Empty response from OpenRouter');
      console.log(`${tag} Generated ${text.length} chars. Writing to cache...`);

      // Step 2: Write to Redis via worker
      await writeToCache(ticker, text);
      console.log(`${tag} OK: ${ticker} (${text.length} chars)`);
      fresh++;
    } catch (e) {
      console.error(`${tag} FAIL: ${ticker} — ${e.message}`);
      failed.push(ticker);
    }

    // Delay between calls (skip delay after the last one)
    if (i < TICKERS.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  console.log(`\n--- Done ---`);
  console.log(`Fresh:  ${fresh}`);
  console.log(`Cached: ${cached}`);
  console.log(`Failed: ${failed.length}`);
  if (failed.length > 0) {
    console.log(`Failed tickers: ${failed.join(', ')}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
