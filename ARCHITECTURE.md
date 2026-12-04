# How a personal agent works

## From a bio to an answer

1. The personal site forwards a submission to Join. A **Draft** is the private workspace for one submission. It tracks the uploaded material, who owns it and whether the build completed.
2. On confirmation, Join sends the build to Relay. A **PersonAgent** stores the profile, searchable passages and sharing rules. A **ContactThread** stores the conversation for one contact. Both use Cloudflare Durable Objects, which give each object its own persistent storage.
3. On each message, Relay identifies the caller. The access check determines which material this caller may read. Retrieval selects passages within that grant. The model gateway sends the permitted material and the question to the configured provider.
4. The **harness** runs one turn of the conversation. It gives the model the current state and available tools. The model can request calls and supply reply text. Relay checks and executes the calls, then returns results to the model for up to four steps.

## Where to make changes

| Area | Starting point |
| --- | --- |
| Owner and visitor pages | `relink-onepager/neurips-site/worker.js` and its `site/` assets |
| Creating and confirming a draft | `andbot-join/worker.js`, `draft-state.js` and `identity-proof.js` |
| Request dispatch and conversation orchestration | `relink-relay/live/index.js` is the runnable JavaScript entry point. It retains code from a historical bundle. The standalone build consumes it directly. The upstream `relink-relay/src/contact.ts` and `src/index.ts` implement an earlier event relay. They are not the TypeScript sources of this entry point. Edit and test `live/` when changing standalone behavior. |
| Model turn instructions and response parsing | `relink-relay/live/harness-turn.js` |
| Access grants and searchable material | `relink-relay/live/context/` |
| Identity and account linking | `relink-relay/live/identity-web.js` and `identity-store.mjs` |
| External clients | `agent-http-routes.js` serves A2A (agent-to-agent messaging). `mcp-http-routes.js` serves MCP (assistant tools). Both live under `relink-relay/live/`. |
| Text model selection and provider calls | `relink-relay/live/model-client.js` and `bio/worker/src/model-gateway.ts` |

## Reading the configuration

The launchers in `scripts/standalone/` are the source of the local and Cloudflare defaults. `HARNESS` selects the tool-using conversation loop. `A2A_CONTEXT` lets an authenticated personal connector continue an agent-to-agent conversation. `CARDS_DATA` includes structured profile data in streaming replies for the visitor page to render. Jev is an optional decision model that scores routing choices. A layer groups material by access rules, and a sim is a synthetic test profile. `DIR_SEED_EMPTY` starts the directory without seeded profiles. The [conversation storage settings](README.md#run-locally) control additional logging and transcript detail.

Older code also refers to an event **node** (an event's group of people), a **preset agent** (a pre-created profile) and a **knock** (an introduction request). The event network is operated separately. A standalone installation can create personal profiles, retrieve material and serve visitors without registering with a network.
