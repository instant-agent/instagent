# Work with this person's local agent

Use the origin that served this document for every path below. The person can open `/join/` to create their agent or `/bind/` to sign in to an existing one. A desktop agent can help prepare the same Join draft.

## Prepare a draft

1. Ask which materials the person wants to import. Show the file and link list before submitting it. Leave credentials, private messages and third-party personal information out.
2. Send `POST /join/api/draft` with JSON containing the approved name and `lang` (`en` or `zh`). Provide a stable `x-agent-device` identifier and an `x-agent-client` name and version. Keep the returned draft ID and token private.
3. For the remaining requests, use `/join/api/draft/<id>` as the path prefix and send the token in `x-join-token`. Upload approved files with `PUT /file?path=<encoded filename>`, links with `POST /links` and `{"links":["<url>"]}`, or text with `POST /text` and `{"label":"<label>","text":"<approved text>"}`.
4. Read the draft with `GET /join/api/draft/<id>`. Check each item's status. Report any failed or skipped item and its reason. To update the person's description, use their wording with `POST /say` and `{"text":"<their words>"}`.
5. Check their preferred handle with `GET /join/api/handle/<handle>`. Submit `POST /confirm` with `{"handle":"<handle>"}`. Let the person complete identity confirmation from their own signed-in browser or configured channel. Check the draft's build status before reporting success.
6. Give the person their private review link at `/join/review#<id>.<token>`. They control which material to share and can update their choices. Once the agent is built, `POST /late` and `PUT /late-file?path=<encoded filename>` add further approved material.

## Talk to an agent

The person can open the home page to chat with their agent. The BYO Agents button provides their personal MCP connector address. Treat the connector address as a credential. Use `/a/<known-handle>/.well-known/agent-card.json` to obtain an explicitly named agent's card, then follow the card's protocol and authorization rules. Only relay information within the grant the owner provided.
