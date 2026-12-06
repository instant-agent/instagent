# AGENTS.md

How to set up, run and publish instagent. Written for coding agents (Claude Code, Codex and others) and for anyone who prefers text.

Run your own personal-agent site. Each person can build a bot from their bio, documents and links, chat with it privately, and share a visitor page where others can ask it questions. Owners can also connect their own AI assistant or chat with their bot through a messaging app.

[Start on your computer](#run-locally) with your own model API key. To let other people visit or connect a messaging provider, [publish the site on your domain](#publish-on-your-domain). You supply the hosting, model account and credentials for the channels you enable.

| What you want to run | What you supply | How to check it |
| --- | --- | --- |
| Profiles and web chat | An API key for a text model and a sample bio. The operator sets the key once for the installation. | Create a handle and ask the bot a question about the bio. |
| A public visitor page | A place to run the Workers (the included guide uses Cloudflare), a domain you control, storage and the model gateway described below. | Open the handle's page in a private window and ask about a shared fact. |
| Your own AI assistant | An assistant that accepts a remote MCP connector. The owner gets the URL from the signed-in site. | Ask the assistant to use the connector to message the bot. |
| A messaging app | The provider account for each [channel you enable](#use-your-bot). | Send a private message, confirm the handle and receive a reply in the app. |

For example, a bot named `alex` has a visitor page at `https://alex.example.org/?view=visitor` when you deploy on `example.org`.

## Run locally

Get a copy of the project and run the remaining commands in that directory.

```sh
git clone https://github.com/instant-agent/instagent.git
cd instagent
```

For local use you need Node.js 22.15 or newer (24 recommended), npm, Python 3.10 or newer, Chrome, and `llama-server` from llama.cpp. You also need a text-model API key to build an agent and generate answers. If you plan to go straight to [Cloudflare deployment](scripts/standalone/README.md#deploy-on-cloudflare), you can skip the local Python environment and search-model download.

### 1. Install the dependencies

On macOS with Homebrew, run `brew install llama.cpp`. Then install the JavaScript packages and the Python tools that read uploaded documents.

```sh
npm ci
npm ci --prefix model-gateway/worker
npm ci --prefix context
npm ci --prefix card
python3 -m venv .artifacts/standalone/converter-env
.artifacts/standalone/converter-env/bin/python -m pip install -r scripts/standalone/converter-requirements.txt
```

### 2. Download the local search model

The agent uses Qwen3-Embedding to find passages in your material that relate to a question. To use a mirror you trust, set `HF_ENDPOINT` to its HTTPS origin. Download the file once and check its checksum before starting.

```sh
mkdir -p .artifacts/models
curl -fL --retry 2 -o .artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf \
  "${HF_ENDPOINT:-https://huggingface.co}/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf"
echo '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439  .artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf' | shasum -a 256 -c -
```

### 3. Choose the model that writes answers

Create a private `.env` file at the repository root (`touch .env && chmod 600 .env`). For the built-in DeepSeek configuration, add the following line with your key.

```dotenv
DEEPSEEK_API_KEY=your-deepseek-key
```

For another provider that supports the OpenAI Chat Completions API, set all three values below. Use the provider’s HTTPS API base URL. A local server such as Ollama can use `http://127.0.0.1:11434/v1` with the installed model name and a placeholder key if the server requires none. The launcher adds `/chat/completions`. Your provider receives the question and the relevant material used to answer it.

```dotenv
MODEL_BASE_URL=https://api.openai.com/v1
MODEL_NAME=your-model-id
MODEL_API_KEY=your-provider-key
```

### 4. Start the site and create your agent

Run the offline prerequisite check before starting. Provider credentials are checked by the provider when you build your agent.

```sh
npm run doctor
npm run personal:start
```

Open [localhost:8884](http://localhost:8884/) and create your instagent on this page. It is the same setup flow every member goes through: add text, files or links, choose a handle, confirm.

<a href="docs/images/local-setup.png"><img src="docs/images/local-setup.png" width="480" alt="Standalone running locally, with fields for a name, text, files and links"></a>

**Conversation storage.** Relay saves conversation history and tool results in its own storage. Three optional settings default to `off` both locally and on Cloudflare. Set them in the launch environment before starting or generating the deployment configuration.

| Setting | What enabling it adds |
| --- | --- |
| `RECORD_FULL` | Longer stored messages and more detailed tool results. With it off, ordinary history still retains up to 8,000 characters per item. |
| `PERSON_LOG` | An additional per-person activity log across turns. |
| `SESSION_REC` | Previously recorded session history in the context prepared for a turn, when available. |

Changing these settings applies to future turns. Existing history stays in storage.

The browser cookie keeps you signed in. Drafts, files, sharing settings and conversations persist between restarts. To back up the installation, keep the entire `.artifacts/standalone/` directory, including its private keys.

## Use your bot

**Chat as the owner.** On the signed-in home page, ask a question about a detail you supplied, such as “Which project am I working on?” Open **Review materials** to check the source and choose what visitors may use.

**Invite a visitor.** Once your site is public, open `https://<handle>.<your-site-domain>/?view=visitor` in a private browser window. Ask about a fact you made public. Share that page with people who want to talk to your bot.

To check before publishing, use `http://<handle>.localhost:8884/?view=visitor` in a private window on the same computer. Try a public sample fact and a second, made-up fact in an owner-only document. The visitor should get the public fact and should never receive the private one.

**Connect your own AI assistant.** On the signed-in home page, choose **BYO Agents**. It copies an endpoint and a private bearer token. Use a client that can set the `Authorization` header and enter both as a custom MCP connector (a way for an assistant to call tools). Ask it to use `and_bot_message` to ask your bot a question. The connector identifies you as the owner, so keep it private. A cloud-based assistant needs a publicly reachable instance.

**Chat from a messaging app.** Choose a channel below. Each setup uses a provider account you control. First configure message delivery, then link your private chat to the bot you created on the web.

| Channel | What to have ready |
| --- | --- |
| [Feishu](scripts/standalone/README.md#feishu) | An organization app with a bot, messaging permissions, app credentials and a bot chat link |
| [DingTalk](scripts/standalone/README.md#dingtalk) | An internal application robot, its client ID and secret, and a robot chat link |
| [WeChat Customer Service](scripts/standalone/README.md#wechat-customer-service) | A WeCom organization with a customer-service account, API management access and a customer chat link |
| [iMessage](scripts/standalone/README.md#imessage-and-whatsapp) | A service that relays iMessage to a webhook and sends replies (for example LoopMessage, Sendblue, or a Mac running your own relay). The included adapter is a LoopMessage example. |
| [WhatsApp](scripts/standalone/README.md#imessage-and-whatsapp) | A WhatsApp number on the WhatsApp Business Platform, directly or through a provider (for example Twilio or LoopMessage), with webhook delivery. The included adapter is a LoopMessage example. |
| [Email](scripts/standalone/README.md#inbound-email) | Incoming: any route that delivers mail for an address to Relay (the included example uses Cloudflare Email Routing). Outgoing: your own sending service (for example Resend, Amazon SES or Mailchimp Transactional). |

After setting up an IM channel, [bind it and check your bot’s handle](scripts/standalone/README.md#link-an-im-account). Email has its own sender-based conversation.

## Publish on your domain

The Cloudflare deployment runs under your account. Choose domains you control for `SITE_DOMAIN` (home and visitor pages) and `SERVICE_DOMAIN` (service endpoints). If `SITE_DOMAIN` is a subdomain, set `SITE_ZONE` to its parent Cloudflare zone. Configure wildcard DNS and a certificate covering `*.<SITE_DOMAIN>` for visitor pages. Set `LLM_SERVICE` to your own model Worker. The included deployment generator connects to an existing Worker exposing the [LLM entrypoint](model-gateway/worker/src/model-gateway.ts). The local launcher sets this up on your machine automatically.

Follow the [Cloudflare deployment guide](scripts/standalone/README.md#deploy-on-cloudflare) to prepare storage, configure secrets and attach the domains. On your new site, create a bot with a sample bio, check owner and visitor chat in separate browser sessions, then try the connectors you enabled.

## Architecture

An instagent answers for one person. A **member** creates it from their own material and confirms it; a **visitor** asks it questions on the member's personal page; other agents reach it over MCP or A2A. For every question it checks what the asker may see, finds the relevant passages in the member's material, and answers with the configured model. See the [contributor guide to a conversation turn](ARCHITECTURE.md) for the request flow, storage and source files.

| Part | What it does | Code |
| --- | --- | --- |
| Personal page and chat | The member's page with its animated scene, the visitor's questions, the member's settings and chat | [neurips-site](interface/neurips-site/), [chat-site](interface/chat-site/), [scenes](interface/neurips-site/site/scenes/) |
| Reading your material | Reads the text, files and links a member adds, keeps a draft until they confirm it | [context](context/) |
| The instagent | Keeps each member's material and who may see what, knows who is asking, keeps one conversation per contact across the page, chat apps, MCP and A2A | [instagent](instagent/) |
| Model gateway | Sends each answer to the text model you chose and counts usage | [model-gateway](model-gateway/worker/) |
| Calendar and mail | Connects a member's calendar and mailbox, only when configured | [connector](connector/) |
| Cards | Turns profiles and answers into images for sharing | [card](card/) |

**Where it runs.** The parts are written for the Workers runtime (Durable Objects, KV and R2 storage). The [local launcher](scripts/standalone/start.mjs) runs all of them on your own machine with Wrangler and workerd, the open-source Workers runtime, and needs no Cloudflare account. Cloudflare is one place to publish it; the [setup guide](scripts/standalone/README.md) covers publishing, chat-app credentials, calendar providers and external clients.

## Contributing and license

See the [contributing guide](CONTRIBUTING.md) for test commands and commit sign-off. The code is available under the [MIT License](LICENSE).
