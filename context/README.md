# andbot-join: creating an agent

The join Worker is where an owner creates their agent. The page (`site/join/`) takes text, files, a folder and the owner's own links, reads each one as it arrives, and shows what was read or why an item was skipped. The review page (`site/join/review.html`) lets the owner check how the agent will introduce them, edit their goals and confirm.

## Reading

- Files go through the document reader (`material-reader.js`): locally the launcher's converter, or Workers AI toMarkdown when `DOCUMENT_PROVIDER=cloudflare` is set.
- Data exports from LinkedIn, X and Instagram are read for the owner's own profile and posts only; messages and contacts are never read (`exports.js`).
- Screenshots the owner picks are transcribed by the vision model.
- A personal site is read from its home page and a few same-site links; each page is judged for how it relates to the owner. Public GitHub, Bluesky and Hugging Face profiles are read through their public APIs (`sources-api.js`).
- A site that refuses programmatic reading (403/429/503), or needs a sign-in, is skipped and the owner is asked to paste the text, upload an export or a screenshot. Nothing is bypassed. `sites.js` lists which sites count as a person's own profile.

## Building

Once the owner confirms, the `Draft` Durable Object builds the agent step by step through the relay's admin API: ingest the material (`PUT /admin/agent`), catalogue it, write the voice card, the person cards and the avatar, and record the owner (`owner:<contact>`).

## Bindings and keys

- `FILES` (R2): uploaded files and their text.
- `DRAFT` (Durable Object): one per draft; `_ip:<address>` instances rate-limit.
- `RL` (KV): shared with the relay; confirmation codes `code:J…`, the directory and owner records.
- `RELAY` and `BIO_LLM` service bindings; `BROWSER` for pages that need JavaScript (no sign-in cookies).
- `OPS_KEY` (relay admin calls), `CLAIM_KEY` (the relay telling join a code was confirmed; the relay's `JOIN_CLAIM_KEY` has the same value), `OPERATOR_KEY` (operator calls, header `x-operator-key`), optional `GITHUB_TOKEN`.
- `SITE_DOMAIN`, `JOIN_ORIGIN`, `HANDLE_DOMAIN`, `REVIEW_URL`, `DEFAULT_NODE`: addresses and the default node (see `hosts.js`).
- `CONFIRM_LIVE`: "1" sends confirmation codes; otherwise only the handle is kept.

Tests: `npm test` in this folder; `npm run test:workerd` runs the Durable Object tests in workerd.
