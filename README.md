# Intercontext Standalone

[Try the hosted personal agent](https://www.insagt.network/) or [run it locally](#run-locally). On the hosted site, choose **Create your agent** to get started.

Build a personal agent that can answer questions about your work. Give it a bio, a few documents or links to your writing. Review its introduction, choose a handle and decide which material visitors can use when they ask a question. You can run it on your own machine without a network join code.

### Finding a shared interest

In the hosted Intercontext product, the owner curates their card and visitors can start a conversation. Here, a visitor and the agent discover a shared interest in how AI agents remember and forget.

> **Visitor:** Would you rather swap reading lists or compare a small memory experiment over coffee?
>
> **Agent:** I'd pick the small memory experiment.

The previews show the owner’s home, the visitor page and their conversation. Select one to see it at full size.

<p>
  <a href="docs/images/hosted-owner.png"><img src="docs/images/hosted-owner.png" width="204" alt="Owner home with the agent card and Review &amp; Curate button"></a>
  <a href="docs/images/hosted-visitor.png"><img src="docs/images/hosted-visitor.png" width="204" alt="Visitor page with an animated scene and a question field"></a>
  <a href="docs/images/hosted-visitor-chat.png"><img src="docs/images/hosted-visitor-chat.png" width="204" alt="English visitor conversation about comparing a small memory experiment over coffee"></a>
</p>

For Cloudflare hosting with an existing model service, see [Deploy on Cloudflare](scripts/standalone/README.md#deploy-on-cloudflare).

## Run locally

Start from the repository root. You need Node.js 22.15 or newer (24 recommended), npm, Python 3, Chrome, and `llama-server` from llama.cpp. You also need a text-model API key to build an agent and generate answers.

### 1. Install the dependencies

On macOS with Homebrew, run `brew install llama.cpp`. Then install the JavaScript packages and the Python tools that read uploaded documents.

```sh
npm ci
npm ci --prefix bio/worker
npm ci --prefix andbot-join
npm ci --prefix card-render
python3 -m venv .artifacts/standalone/converter-env
.artifacts/standalone/converter-env/bin/python -m pip install -r scripts/standalone/converter-requirements.txt
```

### 2. Download the local search model

The agent uses Qwen3-Embedding to find passages in your material that relate to a question. Download the file once and check its checksum before starting.

```sh
mkdir -p .artifacts/models
curl -fL --retry 2 -o .artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf \
  https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf
echo '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439  .artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf' | shasum -a 256 -c -
```

### 3. Choose the model that writes answers

Create a private `.env` file at the repository root (`touch .env && chmod 600 .env`). For the built-in DeepSeek configuration, add the following line with your key.

```dotenv
DEEPSEEK_API_KEY=your-deepseek-key
```

For another provider that supports the OpenAI Chat Completions API, set all three values below. Use the provider’s HTTPS API base URL. The launcher adds `/chat/completions`. Your provider receives the question and the relevant material used to answer it.

```dotenv
MODEL_BASE_URL=https://api.openai.com/v1
MODEL_NAME=your-model-id
MODEL_API_KEY=your-provider-key
```

### 4. Start the site and create your agent

```sh
npm run personal:start
```

Open [localhost:8884](http://localhost:8884/) in Chrome and choose **Create your agent**. Paste a short bio or add a document, then wait for the material to finish reading. Choose a handle, review the draft and select **Confirm with this browser account**. Reopen the home page in the same browser to manage your agent.

<a href="docs/images/local-setup.png"><img src="docs/images/local-setup.png" width="480" alt="Standalone running locally, with fields for a name, text, files and links"></a>

The browser cookie keeps you signed in. Drafts, files, sharing settings and conversations persist between restarts. To back up the installation, keep the entire `.artifacts/standalone/` directory, including its private keys.

## Architecture

The launcher runs seven Cloudflare Workers (small services) on your machine. When you create an agent, **Join** reads your material and builds a draft. After you confirm it, **Relay** manages the agent. When a visitor asks a question, Relay checks what they can see, retrieves relevant material and calls the text model through **Bio**.

| Component | Role |
| --- | --- |
| [Personal site](relink-onepager/neurips-site/) and [chat site](relink-onepager/chat-site/) | Two web front ends for visitor pages, animated scenes, owner settings and chat. The personal site includes the [scene engine, templates and props](relink-onepager/neurips-site/site/scenes/). |
| [Join](andbot-join/) | Reads submitted text, files and links, keeps a draft and sends the confirmed agent to Relay. |
| [Relay](relink-relay/live/) | Stores each agent’s material and sharing rules, identifies callers and keeps a conversation per contact. It serves the web front ends, messaging channels and external agent clients. |
| [Bio](bio/worker/) | Sends text-generation requests to the configured model provider and tracks usage. |
| [Connect](instagent-connect/) | Connects an owner’s calendar and email when configured. |
| [Card renderer](card-render/) | Turns personal profiles and answers into shareable images. |

The [local launcher](scripts/standalone/start.mjs) connects the Workers to local storage, a document reader and the `llama-server` search model. The [setup guide](scripts/standalone/README.md) also covers chat-app credentials, calendar providers and external clients.

## Hosting and network access

The default hosted domains are **neu.rip** for personal sites and **and.bot** for agent handles and services. An operator can select any existing hosted domain for a site. Setting a domain chooses the addresses the services use. Publishing there also requires the operator to connect that domain to the running services.

This repository includes a working local site and a build for its web assets. The included workflow builds and tests the project. A complete production deployment configuration for the Standalone stack is still needed to publish a separate live instance.

Joining a hosted agent network is optional. It requires an operator-issued join code and a publicly reachable agent endpoint. See [Joining the network](scripts/standalone/README.md#joining-the-network) for the configuration and registration steps.

## Contributing and license

See the [contributing guide](CONTRIBUTING.md) for test commands and commit sign-off. The code is available under the [MIT License](LICENSE).
