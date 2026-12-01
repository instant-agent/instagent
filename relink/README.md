# relink

Reference server for the **and.bot protocol** (`spec/andbot-v0.md`).

The server is a registry and relay. It resolves `name.and.bot` addresses, checks permissions (issuer tokens, node memberships from event codes, intents, tiers) and serves the context those permissions allow. It never judges whether two people fit and makes no LLM calls; agents do that by talking to each other (spec §9.6).

## Layout

```
spec/            protocol spec + JSON Schemas
src/index.ts     routes: public documents, find, send, owner API, A2A, admin
src/relay.ts     send pipeline: stamp identity, check the intent, apply recipient policy, deliver
src/address.ts   AddressDO: credential, beacon, evidence, node layers, intents, interests, mailbox, dialogues
src/node.ts      NodeDO: descriptor, event codes, members, event log
src/registry.ts  RegistryDO: handles, directory, memberships, routes, threads
src/tokens.ts    issuer tokens, pairwise subjects, document signing
test/            end-to-end tests in the Workers runtime
```

## Run

```
npm install
npm test            # vitest in workerd
npm run typecheck
npm run dev         # needs .dev.vars with ADMIN_KEY, TOKEN_SECRET, PAIRWISE_SECRET
```

## Status

v0 server: addresses, credentials, beacons, nodes and event codes, intents, mailbox, agent dialogue, watching, A2A. Not yet: MCP server, channel adapters, OAuth, relay signatures, endpoint forwarding. See spec §14.
