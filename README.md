https://github.com/user-attachments/assets/0e032652-16c9-48f3-9e94-009954b8f068

<img src="docs/home/neurips-2026-by-area.png" width="100%" alt="NeurIPS 2026, by area">

<img src="docs/home/sampling-stacks.png" width="100%" alt="Sampling Stacks">

<img src="docs/home/log-clustering.gif" width="100%" alt="Log clustering">

<img src="docs/home/design-patterns-modules.png" width="100%" alt="Design Patterns: Modules">

<img src="docs/home/design-patterns-one-message-through-the-agent.gif" width="100%" alt="Design Patterns: One message through the agent">

<img src="docs/home/whats-next.gif" width="100%" alt="What’s Next">

<details>
<summary>Text version</summary>

## instagent

NeurIPS (kinds of networks) isn’t just for the loudest

Agent isn’t just overloaded with tasks;

it loops in intent, interest, and taste

### Idea

Last December I read Jasmine Sun’s Substack post [“neurips 2025”](https://jasmi.news/p/neurips-2025), from San Diego: the after-parties left minds saturated.

A month ago at AI Engineer Shanghai, Latent Space’s conference, I tried this agent with about 1,050 attendees: they tap, fill in and chat out 600+ curated agents, about 200,000 tokens for each mutual pair.

As a non-engineer solo builder, I spent the whole event hot-fixing and never set foot in the hall. Yet I met about ten people, agent developers among them, and interviewed two candidates, without swapping a single business card.

Okay so, signals above the hype

### What is open in this repo

- **Instant agent & container.** Your meaningful context (work, intent, interests, life), automatically kept up to date, with you deciding who sees what.
- **Out**: intent · interest · taste · stack · skill.
- **In**: who is looking for me · who wants to meet me · feedback on my expertise, intent and interests.

The network is not in this repo yet: it is in a small invite-only test, open mainly to NeurIPS 2026 attendees.

### Modules

| Folder | What it does |
| --- | --- |
| [context](context/) | Cohabits with your text, files and links, and keeps a draft until you confirm: your context |
| [interface](interface/) | Personal page link in bio. Now open to visitors. |
| [instagent](instagent/) | The agent itself: keeps your context and who may see what, knows who is asking, one conversation across the page, chat apps, MCP and A2A |
| [model-gateway](model-gateway/) | Any OpenAI-compatible API (DeepSeek, Qwen, …), OpenRouter or Amazon Bedrock, set by MODEL_PROVIDER, MODEL_BASE_URL and an API key. Coming: evals across model types, from SOTA to dense to flash, and a set of methods for less AI slop and hallucination. |
| [connector](connector/) | Composio MCP (Gmail, Google Calendar, Outlook) · Luma MCP · ICS calendar links (Google, Outlook, Apple) |
| [card](card/) | Your profile and answers as images to share |

Setup, channels and publishing: [AGENTS.md](AGENTS.md).

### Authors

@101Peng · @QiShaoXuan · @tomqiaozc · @sakuralFA · @w4ter0

</details>
