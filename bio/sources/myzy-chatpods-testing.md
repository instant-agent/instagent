# ChatPods — Podcast MVP & User Testing
> MYZY.AI | Mar 2024 – Jul 2025

## Summary
PENG designed and ran a rigorous MVP testing framework for ChatPods, the team's podcast product. He identified the university-to-workforce transition cohort as a pure-incremental market, designed a 7-day "Priority Use" experiment to isolate genuine product-market fit from forced behavior, and developed a structured interview framework including a novel "Agent Thought Transparency" probe.

## Market Thesis: Pure Incremental Users
- The podcast market already has many products; changing existing user behavior requires an extremely strong use case
- PENG identified the cohort transitioning from upper-level university to early career as a critical pure-incremental market
- Market data supported this: these users shift from heavy visual work (classes, writing papers) to work and commuting, making them more active audio content consumers

## 7-Day "Priority Use" Experiment Design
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
- Metrics observed: product interaction tolerance and feature completion rate; actual usage vs. pre-experiment survey baseline; if users stopped mid-experiment, they could switch back to habitual apps

**Phase 2: Natural Use (Days 4–7)**
- The priority-use requirement was removed
- Observed whether users voluntarily continued using ChatPods
- Tracked which specific features they used organically

## Pre-Experiment Design
6 AI+podcast experience modules were being explored simultaneously; short-term it was hard to advance all at once — needed sharper focus.

**Scope and constraints:**
- Early product would touch at least 3 usage-depth tiers and 5–6 persona scenarios; needed to lock down the Feature × Persona intersection with highest value and sustainability
- Test build was the Mar 7–14 online version; duplex interaction, content recommendation, and search were not yet fully polished
- Some user dissatisfaction was expected; key focus was on user feedback about the overall product framework value
- This round was a pre-experiment before the final 100–200 sample experiment
- All participants were native English speakers or had been in English-speaking countries since primary/secondary school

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

**Evaluation framework:**
- Word-of-mouth = Innovation Experience × User Feeling {Need Depth × Persona Scenario}
- At least 100–200 users across segmentation and persona combinations needed for reliable conclusions

**Key observation dimensions:**
- Blockers: the moment and scenario where user decides to abandon
- Frictions: experiences that feel awkward, hard to understand, or require adaptation
- Usage gap: reasons for difference between expected and actual podcast consumption
- Must-haves: features required for user to consider continued use
- Highlights: experiences with clearly elevated value

## Agent Thought Transparency Probe
- Showed users the Agent's thinking process and its 5-episode personalized recommendations based on user behavior
- Three-layer probing design:
  - Layer 1: "If there is a button to open the agent's thought records, would you feel more likely to chat with and curate the agent after reading those records?"
  - Layer 2: "How do you evaluate the recommendation match rate and its reasonability? Score from 5 (it's all for me) to 1 (what a shit)."
  - Layer 3: "What is the overall value if we show the agent's thoughts to you as a function?"

## Key Findings and Recommendations
**User-type differentiation:**
- The product framework created stronger differentiated perception and attraction for heavy users and zombie users
- Prerequisite: Setup must efficiently collect user preferences and accurately analyze them to deliver personalized search/recommendation experiences

**New-to-podcast users:**
- These users benchmark podcast against video and news reading efficiency
- Without a "hands and eyes busy" scenario (driving, exercising), attraction difficulty is actually higher
- Start from their genuine interests and expertise areas; match with more granular topic/domain selections
- Let users first discover how rich the podcast world is, with a simpler and more usable experience

**Agent behavior improvements needed:**
- After collecting personalized tags, must strengthen the Agent's ability to proactively align, collect feedback, and reflect in real-time

**Information-dense / domain-specific users:**
- Strengthen information feed and related recommendations
- Prioritize building personalized association recommendations from search and listening behavior

**Users who find listening inefficient but AI-structured content efficient:**
- As long as voice mode can be kept off by default, the product can still provide clear value
- Surface more decision-making information in single-episode conversations and search recommendations

## User Interview Question Framework
- Q1. Blockers — Moments that made you stop using the app
- Q2. Friction Points — Anything specific that bothered or distracted you
- Q3. Expectation Gap — Clear negative experiences in existing use cases
- Q4. Must-have Improvements — Changes needed for consistent use
- Q5. Agent Thought Transparency — Three-layer probing on showing agent's reasoning
