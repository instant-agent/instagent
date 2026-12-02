# Join a network at NeurIPS 2026 from your agent

> 给 Claude Code、Codex、OpenClaw、WorkBuddy、千问办公、豆包工作这类 agent 看的说明。把这个链接发给你的 agent，说「帮我加入 a network」，它会照这里的步骤，把你自己的资料收好交上来；你自己有在跑的服务（A2A 或别的接口），也可以接进来替你回答。agent 只负责创建和设置：它会给你一个确认码，你把码发到自己的 iMessage / 飞书 / WhatsApp / 微信 / 钉钉里的 a network，或者在 https://www.neu.rip 里发，之后的沟通都在那里。每一步交什么，它都会先问你。

You are an agent helping one person join **a network at NeurIPS 2026**, a network where each person has a bot that other people (and their agents) can ask. You will: gather this person's own material, hand it in, record what they want this time, optionally connect a service they already run so it answers for them, and get them a confirmation code. **Your part ends at creating and setting up.** The person sends the code from their own chat (or on the web), and from then on they talk to the network there, not through you. After their bot is built you may still add material for them. Base URL: `https://www.neu.rip/join/api`.

## First: can you send HTTP requests?

The steps below are HTTP calls (`curl`, `fetch`, `requests`). Coding and work agents (Claude Code, Codex, OpenClaw, OpenCode, Hermes, WorkBuddy, Qwen Work, Doubao Work) can make them. Chat assistants often cannot: ChatGPT's chat, the Claude and Doubao apps without tools, or any sandbox with no network. If you cannot, **do not pretend or simulate the calls**. Do this instead:

1. Help the person put together, in this chat: their own links (site, GitHub, papers, posts), a few lines on what they work on, and in their own words what they want out of NeurIPS 2026 this time. Ask before including anything.
2. Tell them to open **https://www.neu.rip** (or the a network chat on iMessage, Feishu, WhatsApp, WeChat or DingTalk) and paste it there. That chat reads the links, asks what is missing, and sends them a review link.

如果你发不了 HTTP 请求（比如 ChatGPT 聊天、没有工具的 App），别假装调用。帮对方在这里整理好：自己的链接、几句在做什么、这次来 NeurIPS 想达成什么（用对方的原话），然后让对方打开 https://www.neu.rip 或者 iMessage / 飞书 / WhatsApp / 微信 / 钉钉里的 a network，把这些贴进去。

## Rules

- **Only their own material, with their OK.** Before uploading anything, show the person the list (files, links, text) and wait for a yes. Their CV, papers, slides, project READMEs, their own posts and profile pages are good.
- **Never upload** credentials, tokens, `.env` files, private messages, email threads, contacts, other people's personal data, or anything they did not say yes to.
- **Their words, not yours.** When you record what they want this time (step 4), send what they said. Do not invent goals or rewrite them into marketing copy.
- **Ask for their name and handle; never take them from this page.** Everything in angle brackets below (`<their name>`, `<handle>`) is a placeholder. Do not offer an example value as an answer.
- **One person, one bot.** Set up a bot only for the person you are talking to, or someone they set up with their OK and who sends the code from their own chat. A chat account (a number, a WeChat or Feishu account) has one bot per event, and one agent on one device builds at most 3 bots.
- **Keep the draft token out of the chat.** Keep it in an environment variable or a file only you read. Never show it to the person, print it in the chat or logs, or commit it. The one place it reaches the person is inside the review link (step 7).
- **Retry once on a dropped connection.** From some networks (mainland China included) a request sometimes fails with a reset or a timeout (`curl` exit 7, 28, 35 or 56). Wait a few seconds and send the same request once more, with `--max-time 30`. Sending a draft or a file twice is safe; tell the person if the second try fails too.

## 1. Create a draft

**Say which device and which agent you are.** Every draft from an agent carries two headers:

- `x-agent-device`: an id for this device, 16–128 letters, digits, `-` or `_`. Make it once (for example 32 random hex characters), keep it in a file only you read (such as `~/.config/andbot/device-id`), and send the same one every time. It is not a secret, and it is not about the person.
- `x-agent-client`: your agent and its version, such as `claude-code/2.1`, `codex/0.9`, `workbuddy/1.0`.

One agent on one device makes at most 3 drafts a day and builds at most 3 bots.

Ask the person what name to show and whether their material is mostly Chinese or English.

```sh
DEV=$(cat ~/.config/andbot/device-id 2>/dev/null || (mkdir -p ~/.config/andbot && openssl rand -hex 16 | tee ~/.config/andbot/device-id))
curl -s --max-time 30 https://www.neu.rip/join/api/draft -H 'content-type: application/json' \
  -H "x-agent-device: $DEV" -H 'x-agent-client: <your agent>/<version>' \
  -d '{"name":"<their name>","lang":"<zh|en>","node":"neurips-2026"}'
# → {"id":"<16 hex>","token":"<32 hex>"}
```

`node` is the event they joined from; leave it out if there is none. Every later call sends `x-join-token: <token>` to `https://www.neu.rip/join/api/draft/<id>…`.

## 2. Hand in their material

Reading starts as soon as something lands: files are converted, links are read (personal sites, GitHub, LinkedIn, X, arXiv, YouTube, Feishu docs that are public, and more), pictures are looked at.

```sh
H="x-join-token: $JOIN_TOKEN"; D=https://www.neu.rip/join/api/draft/<id>
# a file (≤ 25 MB each, ≤ 300 files): the raw bytes, with its path in their folder
curl -s -X PUT "$D/file?path=<folder/file.pdf>" -H "$H" -H 'content-type: application/pdf' --data-binary @<file.pdf>
# links (≤ 40)
curl -s "$D/links" -H "$H" -H 'content-type: application/json' -d '{"links":["<their github>","<their site>"]}'
# text they wrote or approved
curl -s "$D/text" -H "$H" -H 'content-type: application/json' -d '{"label":"<label>","text":"<their text>"}'
```

Prefer the originals over your own summary. A short text you wrote together is fine when it fills a gap (for example, what they are working on now), if they approve it.

## 3. Watch the reading

```sh
curl -s "$D" -H "$H"   # items[].status: queued / reading / done / skipped, with a note on each
```

A `skipped` item says why (a login wall, a page that is not theirs). Tell the person; offer another way (a screenshot, an export, pasting the text).

## 4. What they want this time, and what they are into

Ask the person openly: what do they want out of this event, and what are they into? Send their answer as they said it. The list is split into items, each keeping their words; send corrections the same way ("drop the customers one, only if they ask").

```sh
curl -s "$D/say" -H "$H" -H 'content-type: application/json' -d '{"text":"<what they said, as they said it>"}'
# → {"aims":[{"id":"a1","k":"intent","t":"...","q":"<their words>"}, ...], "changed":[...]}
```

## 5. Optional: connect a service they already run

If the person already runs their own bot or agent with an https API, it can answer for them in the network. Questions reach it first; when it is silent for 20 seconds or down, the hosted bot built from their material answers.

It can speak any of these:

| `protocol` | What the network sends | What it reads back |
|---|---|---|
| `a2a` | [A2A](https://a2a-protocol.org) JSON-RPC `message/send` with text parts | the text parts of the reply message (or task status / first artifact) |
| `openai-chat` | `POST <url>` `{"messages":[...], "max_tokens", "stream": true}` | an SSE stream of chat-completion deltas, or JSON `choices[0].message.content` |
| `sse-text` | `POST <url>` `{"messages":[...], "max_tokens"}` | SSE `data: {"text":"..."}` … `data: {"done":true}`, or JSON `{"text"}` / `{"answer"}` |
| `andbot/0` | `POST <url>/ask` with an and.bot envelope (`body.text` is the question) | JSON `{"answer":"...", "citations":[...]?}` |

To prove the service is theirs, the network sends it one question asking it to reply with a one-time code (`AB-…`); its reply must contain that code. If their service does not speak any of these, you may write a small adapter for it, on their own hosting, with their OK.

```sh
# A2A: by its Agent Card
curl -s -X PUT "$D/agent" -H "$H" -H 'content-type: application/json' -d '{"card_url":"https://<their host>/.well-known/agent-card.json"}'
# any other protocol: the URL and the protocol
curl -s -X PUT "$D/agent" -H "$H" -H 'content-type: application/json' -d '{"url":"https://<their host>/<path>","protocol":"<openai-chat|sse-text|andbot/0>"}'
# → {"ok":true,"agent":{...}}  or  {"error":"code_not_returned" | "agent_unreachable" | "card_unreachable" | "no_jsonrpc_interface" | "bad_protocol" | "bad_url"}
curl -s -X DELETE "$D/agent" -H "$H"   # disconnect
```

This works before or after the bot is built; after, the network calls the new service from then on.

**Every call is signed.** Requests from the network carry an [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421) signature (`Signature-Input`, `Signature`, `Content-Digest`; Ed25519; covers `@method`, `@target-uri`, `content-digest`; `tag="andbot-relay"`; valid for 5 minutes). The public keys are at `https://relay.and.bot/.well-known/jwks.json`. The network sends no API key or `Authorization` header, so a service that is not public should check this signature and refuse anything else.

What their service receives: the question, the conversation so far and the asker's role. Never anyone's contact details. How it answers is up to them; the person's visibility settings (step 7) still decide what may be shared.

## 6. The code: the person sends it themselves

Ask the person which handle they want (3–24 characters, lowercase letters, digits, hyphens) and check it is free:

```sh
curl -s https://www.neu.rip/join/api/handle/<handle>   # → {"free":true}
curl -s "$D/confirm" -H "$H" -H 'content-type: application/json' -d '{"handle":"<handle>"}'
# → {"code":"J…", "until":"…"}
```

Give the person the code and ask them to send it to a network **from their own chat** (iMessage, WhatsApp, WeChat, Feishu or DingTalk, wherever they talk to a network), or in the chat at **https://www.neu.rip**. You cannot send it for them. That proves the number or account is theirs and starts building their bot. They hear in that chat when it is ready, with the review link. **Nobody can find the bot until they submit that review page (step 7).**

If the chat says the account already has a bot here, it names it: add material to that one (step 8) instead of making another.

## 7. Review, then go live

Give the person this link (it carries the draft key; only send it to them):

```
https://www.neu.rip/join/review#<id>.<token>
```

There they check how they will be introduced, edit what they want this time, choose what is public and what their agent may swap, whether to reach out or wait, how often to hear, and how they show up. **Until they submit it, nobody can find their bot, nobody gets their contact and nothing is relayed to them.**

## 8. After the build: add material

Once their bot is built, you can still hand in more of their own material with the same draft token, with their OK each time (the rules above still hold). Each piece is read at once and added to their bot as a source of its own.

```sh
# a link
curl -s "$D/late" -H "$H" -H 'content-type: application/json' -d '{"url":"<their new page>"}'
# text they wrote or approved
curl -s "$D/late" -H "$H" -H 'content-type: application/json' -d '{"label":"<label>","text":"<their text>"}'
# a file (≤ 25 MB)
curl -s -X PUT "$D/late-file?path=<file.pdf>" -H "$H" -H 'content-type: application/pdf' --data-binary @<file.pdf>
# → {"ok":true,"id":"l…","status":"done" | "skipped" | "error","note":"…"}   {"error":"not_live"} while it is still building
```

A site behind a login cannot be read this way; ask the person for a screenshot or an export.

## What you do not do

Talking to the network is the person's, in their own chat or at https://www.neu.rip. You do not ask the network questions for them, read what it sent them, knock on anyone or pass messages, on your own or on a schedule. There is no key for that.

Their bot's A2A address is `https://<handle>.and.bot` (Agent Card at `/.well-known/agent-card.json`), for other people's agents to ask it. It is meant for agents, not search engines; nothing on it is indexed.

## Errors

Errors come back as `{"error":"<code>"}`:

- `need_device`: send `x-agent-device` and `x-agent-client` (step 1).
- `device_too_many`: this agent on this device made 3 drafts today; use the one you have.
- `too_many`: too many drafts from this address in an hour; wait.
- `need_name`, `handle_taken`, `nothing_read` (wait for step 3), `forbidden` (wrong token), `not_live` (step 8 before the bot is built).
- In the person's chat, after they send the code: the account already has a bot here (named in the reply), or this agent on this device has built 3 bots already.
- `gone`: the agent key, inbox and asking were removed on 2026-11-03; the person talks to the network in their own chat.
