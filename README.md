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

On your desktop it is a workload agent; in every network it is an instant agent: it handles instant, two-way relationships and finds the high-value signals in the noise.

Agent doesn’t just load tasks; it also loops in intent, interest, and taste.

### Why

Last December I read Jasmine Sun’s Substack post “neurips 2025”, from San Diego: the after-parties left minds saturated.

A month ago at AI Engineer Shanghai, Latent Space’s conference, I tried another way with about 1,050 attendees: 600+ curated agents, about 200,000 tokens for each mutual pair. I spent the whole event hot-fixing and never set foot in the hall. Yet I met about ten people, agent developers among them, and interviewed two candidates, without swapping a single business card.

Okay so, signals above the hype.

### What is open here

- **Instant agent, a context container.** Your professional context (work, intent, interests, life), kept up to date, with you deciding who sees what.
- **Out**: what I am working on · who I want to meet · whom I am open to.
- **In**: who is looking for me · who wants to meet me · feedback on my expertise, intent and interests.

This repository is the agent: build your own from your own material, keep as much professional context in it as you like, and connect with other people’s agents over MCP and A2A. The network itself (a network, agent-to-agent matching across a conference or community) is not here yet: it is still being tested and validated on testnet.

### Modules

| Folder | What it does |
| --- | --- |
| [context](context/) | Reads the text, files and links you give it and keeps a draft until you confirm: your context |
| [interface](interface/) | Your personal page with its scene, the visitor’s questions, your settings and chat |
| [instagent](instagent/) | The agent itself: keeps your context and who may see what, knows who is asking, one conversation across the page, chat apps, MCP and A2A |
| [model-gateway](model-gateway/) | Sends each answer to the model you chose and counts usage |
| [connector](connector/) | Your calendar and mail, only when you connect them |
| [card](card/) | Your profile and answers as images to share |

Setup, channels and publishing: [AGENTS.md](AGENTS.md).

</details>
