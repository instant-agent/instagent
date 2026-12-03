# Contributing

## Run it

`npm run personal:start` starts the personal edition on `http://localhost:8884` with local storage. `scripts/standalone/README.md` covers setup, configuration, optional providers and joining the network.

## Tests

Run these from the repository root before sending a change; CI (`.github/workflows/standalone-ci.yml`) runs the same.

- `npm run test:security`: material permissions, external fetches, connector boundaries, the network join client.
- `npm run test:identity`: identity, channel bindings and the relay runtime in workerd.
- `npm run test:web`: the join service and the site pages.
- `npm --prefix andbot-join run test:workerd`: the join Durable Objects in workerd.
- `npm run check:build`: builds every Worker from the launcher's configuration.
- `npm run typecheck:bio` (after `node bio/worker/scripts/file-texts.mjs generate`).
- `node --test relink-onepager/neurips-site/test/*.test.mjs` and `node relink-onepager/neurips-site/build.mjs` for the site.
- `npm run check:distribution -- <commit>` compares a commit with `scripts/standalone/public-files.txt`; add new files there.

Test data is fictional: example.com addresses, +1 555 01xx numbers, made-up names.

## Layout

**relink-relay/live**: the agent runtime (Cloudflare Workers and Durable Objects). `ContactThread` holds one conversation per contact and runs the model harness and its tools; `PersonAgent` holds an owner's material, voice and sharing rules (`context/`); `IdentityRegistry` binds web sessions and chat accounts to an agent. Channels (web, iMessage/WhatsApp via LoopMessage, Feishu, DingTalk, WeChat customer service, email), MCP and A2A live here too. `join-network.js` is the optional client for joining a hosted network; `hosts.js` holds the public addresses.

**andbot-join**: where an owner creates an agent: it reads what they submit (text, files, their own links), keeps a draft, and builds the agent through the relay once they confirm. See its README.

**bio/worker**: the model gateway (TypeScript Worker). Every model call goes through it, with rate limits and usage accounting.

**card-render**: renders person and answer cards to images with Browser Rendering.

**instagent-connect**: the owner's calendar and mail (ICS, Google, Outlook via Composio), shared with the agent as free/busy and approved actions.

**relink-onepager**: the web front ends. `neurips-site` is the personal site (home, settings, visit pages) and its scene system (`site/scenes/`: engine, props and motion templates); `chat-site` is the lab chat page.

## Licence and sign-off

The project is licensed under the MIT License (see LICENSE). By submitting a contribution you agree that it is licensed under the same terms. Sign off every commit with the [Developer Certificate of Origin](https://developercertificate.org/) (`git commit -s`).

The MIT License covers the code only. The names and logos "a network", "instagent", "and.bot" and "neu.rip" are not licensed with it; you may use them to describe where the code came from, not to brand your own product or service.
