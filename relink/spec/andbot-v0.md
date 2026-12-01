# The and.bot Protocol, version 0 (draft)

- Status: working draft, 2026-10-05. Not stable; breaking changes expected.
- Extension URI: `https://and.bot/ext/v0`
- Reference implementation: `relink-relay/` (Cloudflare Worker + Durable Objects)
- Companion design notes (Chinese, the "why"): `data/reports/2026-10-05-relink-protocol-design.md`

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be interpreted as in RFC 2119 / RFC 8174.

---

## 1. Overview

and.bot gives a person an **address** that other people and other agents can reach, and a **credential** that ties that address to everything the person can be reached through.

It is deliberately thin. It does not define how agents talk; A2A and MCP already do that. It adds only the three things those protocols leave out:

1. **Address resolution**: from `name.and.bot` to an agent card, a mailbox and a relay key.
2. **The credential**: what context a person has supplied, and which reach channels (web, email, iMessage, WhatsApp, Telegram, A2A, MCP) are bound to the address.
3. **The mailbox**: durable, store-and-forward delivery for requests that need the person, or their agent, to act later.

Everything that enters the network, whatever the channel, is wrapped into one **envelope** (§6) and handled by one set of **mailbox semantics** (§7). The rest of the spec maps transports onto those two.

### 1.1 Design constraints

These are product decisions the protocol enforces, not suggestions:

- **Recipient first.** An address exists to be asked. Outbound search ("find me someone who…") is a separate role and is not an address.
- **Public layer only.** An agent answers from the owner's public layer and nothing else. Every answer carries citations and is labelled as agent-generated.
- **The relay is a registry, not a judge.** It resolves addresses, checks permissions (codes, memberships, intents, tiers) and serves the context those permissions allow. It never scores fit, matches people or filters by content.
- **Agents judge, by talking.** Whether two people fit is worked out in agent-to-agent dialogue (§9.6). What makes this safe is a permission rule, not supervision: an agent in a dialogue holds only what its counterpart is allowed to read.
- **Anchored to work.** A request to a person states why it is addressed to *them* (`why_you`), pointing at their work.
- **Everything goes through the relay.** The relay itself never discloses a person's real phone number, email or endpoint: reach targets are relay-side identifiers, and senders appear under pairwise subjects.
- **Disclosure is the owner's call.** What an owner puts into a layer of their context, they have agreed to disclose to that layer's audience. An agent may say anything in what it is permitted to read, including a name or contact details the owner chose to publish. The protocol controls who can read a layer, not what the owner may put in it.
- **Low entry.** One public link (a GitHub or an X profile) is enough to get an address. The protocol has a conformance level for that (§13).

---

## 2. Terminology

| Term | Meaning |
|---|---|
| **Owner** | The person an address belongs to. |
| **Handle** | The owner's name in the issuer's namespace: `[a-z0-9-]{2,32}`, not starting or ending with `-`. |
| **Address** | `<handle>.<issuer-domain>`, e.g. `yipeng.and.bot`. Permanent. |
| **Issuer** | The party that assigns handles and signs credentials. For v0 this is `and.bot`. |
| **Relay** | The service that sits in front of every address: terminates A2A, MCP and channel traffic, enforces policy, holds mailboxes. Operated by the issuer in v0. |
| **Agent** | Whatever answers for the owner: an issuer-hosted agent, a self-hosted server, or a local agent connected through the relay. |
| **Endpoint** | Where the relay forwards traffic for an address. Bindable and replaceable; the address does not change. |
| **Asker** | A principal (person, or a person's agent) sending something to an address. |
| **Originator** | The human at the top of a delegation chain. |
| **Credential** | The issuer-signed record of an address: context, reach, public layer, policy (§4). |
| **Key** | A cryptographic credential used to authenticate a request (§5). Not to be confused with the Credential. |
| **Reach** | One way to get to the address: a channel binding (§4.3). |
| **Public snapshot** | The owner's public layer, held by the relay, used to answer when the agent is offline and to check citations. |
| **Envelope** | The single message format of the protocol (§6). |
| **Intent** | What an owner wants from the network: direction, authority and lifetime in one object; the rule at the top of every chain (§6.4, §10). |
| **Intent agent** | The owner's agent while it works an intent: receiving and judging, and keeping the intent alive by reading (§10.3). |
| **Purpose** | The category of a request or a seeking item: `hire`, `consult`, `invest`, `collab`, `speak`, `meet`, `other`. |
| **Node** | A bounded group of addresses (an event, a cohort) whose members see one layer more of each other (§11). |
| **Event code** | An admission ticket into a node (§11.2). |

---

## 3. Addresses and resolution

### 3.1 Address

An address is the hostname `<handle>.<issuer-domain>`. In v0 the issuer domain is `and.bot`.

- Handles are case-insensitive and stored lowercase.
- The issuer MUST maintain a reserved list (infrastructure names such as `www`, `api`, `auth`, `mail`, `mcp`, `relay`, `find`) that cannot be assigned.
- A handle, once assigned, MUST NOT be reassigned to a different owner, including after revocation (§4.5).

### 3.2 Issuer metadata

The issuer publishes `https://<issuer-domain>/.well-known/andbot.json`:

```json
{
  "issuer": "https://and.bot",
  "protocol": "https://and.bot/ext/v0",
  "authorization_server": "https://auth.and.bot",
  "jwks_uri": "https://and.bot/.well-known/jwks.json",
  "mcp_endpoint": "https://and.bot/mcp",
  "registry": "https://and.bot/registry",
  "relay_connect": "wss://and.bot/connect"
}
```

`jwks_uri` holds the keys the issuer uses to sign credentials and the relay uses to sign forwarded requests.

### 3.3 Per-address documents

For an address `H`, the relay MUST serve:

| URL | Content |
|---|---|
| `https://H/.well-known/agent-card.json` | An A2A Agent Card carrying the and.bot extension (§8.1). |
| `https://H/.well-known/andbot-credential.json` | The public view of the credential (§4.4). |

Both MUST be served by the relay, never by the owner's endpoint directly, so resolution keeps working when the agent is offline or moves.

---

## 4. The credential

The credential is not a login token and not a form filled in once. It is a record that **grows**: it starts with whatever context the owner gives, and accumulates context sources and reach channels over time.

### 4.1 Structure

```json
{
  "address": "yipeng.and.bot",
  "handle": "yipeng",
  "issuer": "https://and.bot",
  "state": "visible",
  "issued_at": "2026-10-05T12:00:00Z",
  "updated_at": "2026-10-05T12:40:00Z",

  "context": [
    { "id": "ctx_1", "kind": "github", "ref": "https://github.com/xxx",
      "status": "processed", "proof": { "method": "oauth", "at": "2026-10-05T12:01:00Z" } },
    { "id": "ctx_2", "kind": "x", "ref": "https://x.com/xxx",
      "status": "processed", "proof": null },
    { "id": "ctx_3", "kind": "site", "ref": null, "status": "suggested" }
  ],

  "reach": [
    { "type": "a2a",      "target": "https://yipeng.and.bot/.well-known/agent-card.json" },
    { "type": "mcp",      "target": "https://and.bot/mcp#yipeng" },
    { "type": "web",      "target": "https://yipeng.and.bot" },
    { "type": "email",    "target": "yipeng@and.bot",          "proof": { "method": "email_code" } },
    { "type": "imessage", "target": "pool:+1XXXXXXXXXX @yipeng", "proof": { "method": "binding_token" } },
    { "type": "telegram", "target": "bot:@andbot_relay @yipeng", "proof": { "method": "binding_token" } }
  ],

  "public_layer": {
    "summary": "One paragraph the agent uses to introduce the owner.",
    "purposes": ["collab", "speak"],
    "snapshot_digest": "sha256:…"
  },

  "policy": {
    "min_tier": { "default": "anonymous", "recruiter": "named" },
    "inbound_allowlist": true
  },

  "endpoint": { "mode": "hosted" },
  "level": "L0",
  "sig": "<issuer JWS over the canonical credential>"
}
```

Field rules:

- `context[].status` is one of `suggested` (the issuer asked for it), `received`, `processed`, `failed`.
- `context[].kind` names where the context comes from. The highest-quality sources are: social accounts (`x`, `bluesky`, `linkedin`), `github`, `substack` and other long-form writing, papers (`paper`, `openreview`, `scholar`), a `local_folder` the owner chooses, and authorised coding-agent sessions (`claude_code_sessions`, `codex_sessions`). The issuer SHOULD steer owners toward these.
- **Local folders and coding sessions never reach the relay raw.** They are processed on the owner's side; only items the owner selected and approved are uploaded, as evidence or node-layer content. For these kinds, `ref` is a label chosen by the owner, never a filesystem path or session id.
- `context[].proof` records that the owner controls the source (§4.3). A source without proof MAY still be used as context but does not count toward `visible`.
- `reach[].target` MUST always be a relay-side identifier; the relay never publishes the owner's real number, email or endpoint URL. An owner who wants to share direct contact details puts them into a layer of their choosing (§9.11).
- `endpoint.mode` is `hosted`, `self_hosted` (with a URL known only to the relay, and the `protocol` it speaks, §8.4.1) or `connected` (reverse WebSocket, §8.4).
- `level` is the conformance level the endpoint has passed (§13).

### 4.2 States

```
draft ──(handle assigned)──▶ addressed ──(≥1 proof)──▶ visible
                                 │                          │
                                 └──────(revoked)──▶ frozen ◀┘
```

| State | Reachable | Listed in registry / `find` | Notes |
|---|---|---|---|
| `draft` | no | no | Context received, processing, issuer still in conversation with the owner. |
| `addressed` | yes, by direct address | **no** | The owner can share the address. |
| `visible` | yes | yes | At least one `context` or `reach` entry has a proof of control. |
| `frozen` | no | no | Revoked. Handle is held, never reassigned. |

The `addressed` → `visible` gate exists because issuance needs only a public link: without it, anyone could register an address built from someone else's GitHub and have it show up in discovery.

### 4.3 Issuance is a conversation

The protocol does not define a registration form. Issuance is a multi-turn exchange between the issuer and the owner, over any channel (web, iMessage, Telegram, or the owner's own AI through MCP, §8.2). The protocol constrains only its outcomes:

1. The owner supplies at least one context source. The issuer processes it into a draft public layer.
2. The issuer MUST show the owner how the agent will introduce them before the address leaves `draft`.
3. The issuer assigns the handle (`addressed`). It SHOULD do so early: an address the owner can share is what makes further steps worth doing.
4. The issuer continues to suggest context sources and reach channels (`context[].status = "suggested"`). It SHOULD say what each step adds to what the agent can do, and SHOULD stop asking when the owner declines.

**Binding a reach channel is a proof of control.** Each binding is done with a one-time binding token:

- The issuer generates a token with at least 128 bits of entropy, stores only its hash, and binds it to `(handle, channel_type)`.
- The token MUST expire within 15 minutes and MUST be single-use (consumed atomically).
- The owner presents it on the channel: sends it to the relay's number, `/start <token>` to the relay's Telegram bot, clicks an emailed link, etc.
- On success the relay records `(issuer, channel_type, channel_user_id) → handle`. That tuple MUST be unique.
- OAuth sign-in (e.g. GitHub) and a signed public post containing an issuer nonce (e.g. X, Bluesky) are proofs for `context` entries.

### 4.4 Public view

`/.well-known/andbot-credential.json` MUST contain only: `address`, `handle`, `issuer`, `state`, `reach[].type` and `reach[].target`, `public_layer.summary`, `public_layer.purposes`, `level`, the list of `context[].kind` that carry a proof, and `sig`. Everything else is visible only to the owner (member key with `credential:read`).

### 4.5 Revocation

Revoking moves the credential to `frozen`. All member keys are invalidated, all reach bindings are released, the mailbox stops accepting items, and the handle stays reserved for the owner.

---

## 5. Keys

Three keys, separated by who is talking to whom.

| Key | Held by | Verified by | Form |
|---|---|---|---|
| **Member key** | Owner, or owner's agent | Relay | OAuth 2.1 access token from the issuer's authorization server, with scopes (§5.1). A self-hosted endpoint SHOULD authenticate with its own key pair (`private_key_jwt`) instead of a long-lived bearer secret. |
| **Asker key** | Asker | Relay only | OAuth 2.1 access token carrying the asker's tier and role (§5.2). |
| **Relay signature** | Relay | Owner's agent | HTTP Message Signatures (RFC 9421) on every request the relay forwards to an endpoint, keys from `jwks_uri`. |

There is **one authorization server** for both A2A and MCP. The MCP endpoint advertises it through OAuth Protected Resource Metadata (RFC 9728); each agent card advertises it in its security declaration. An asker who signed in through MCP has the same identity, tier and quota over A2A.

### 5.1 Member scopes

| Scope | Allows |
|---|---|
| `credential:read` | Read the full credential. |
| `credential:write` | Add context sources, start reach bindings, edit the public layer and policy. |
| `mailbox:read` | Claim and ack mailbox items (§7). |
| `snapshot:write` | Upload the public snapshot. |
| `endpoint:bind` | Change the endpoint. |

### 5.2 Asker tiers and pairwise subjects

An asker key carries:

- `tier`: `anonymous` (no sign-in), `role_verified` (a role was verified once, e.g. by work email), or `named` (the asker chose to disclose identity).
- `role`: present for `role_verified` and `named`, e.g. `recruiter`, `investor`, `researcher`, `organizer`. Set by the issuer from the verification, never by the asker.
- `sub`: **pairwise**. The relay MUST derive a different subject identifier for each recipient handle, so an owner can recognise "the same asker, third time" without learning who it is, and two owners cannot correlate an asker.

Only the relay holds the mapping from pairwise `sub` to real identity. Blocks and abuse actions are applied to the real identity, network-wide.

### 5.3 Relay signature profile

The relay signs every request it forwards to an endpoint, whatever the endpoint's protocol (§8.4.1), with HTTP Message Signatures (RFC 9421):

- **Key.** Ed25519. The public keys are a JWK Set at `jwks_uri` (§3.2); `kid` is the key's JWK thumbprint (RFC 7638). The set MAY hold more than one key while keys rotate.
- **Body.** A `Content-Digest` header (RFC 9530), `sha-256` of the exact body bytes.
- **Covered components.** `("@method" "@target-uri" "content-digest")`.
- **Parameters.** `created`, `expires` (`created` + 300), `keyid`, `alg="ed25519"`, a fresh `nonce` per request, and `tag="andbot-relay"`, so a signature made for this purpose cannot be mistaken for another.
- **Label.** `sig1`.

An endpoint verifies by:

1. checking `tag` and `alg`, that the covered components include the three above, that `created` is no more than 300 s old (a small clock skew ahead is allowed) and `expires` has not passed, and that the `nonce` has not been seen within the window;
2. recomputing `Content-Digest` from the body it received;
3. rebuilding the signature base from its own view of the request (method, full target URI, the `Content-Digest` header, `@signature-params`) and verifying it with the key named by `keyid`, fetching `jwks_uri` again when the `kid` is unknown.

The result is `verified`, `invalid` or `unsigned` (no signature headers). An endpoint SHOULD return it in the response header `x-andbot-relay`; the relay records it with the answer (`signature`), so the owner and the operator can see whether the endpoint checked.

---

## 6. The envelope

Every message in the network is an envelope, whatever transport it arrived on. Channel adapters (§8.3), the A2A binding (§8.1) and the MCP binding (§8.2) MUST produce envelopes before anything else happens.

```json
{
  "v": "andbot/0",
  "id": "01J9Z…",
  "kind": "ping",
  "to": "yipeng.and.bot",
  "from": {
    "sub": "pw_7c1e…",
    "tier": "role_verified",
    "role": "recruiter",
    "name": null,
    "agent": "https://acme-recruiting.example/.well-known/agent-card.json"
  },
  "chain": [
    { "type": "intent", "id": "i_42", "kind": "standing", "scope": { "actions": ["ask", "talk", "ping"], "purposes": ["hire"], "topics": ["agent evaluation"] } },
    { "type": "agent", "card": "https://acme-recruiting.example/.well-known/agent-card.json" }
  ],
  "via": "a2a",
  "purpose": "hire",
  "why_you": ["paper:openreview/abcd1234", "repo:github.com/xxx/yyy"],
  "body": { "text": "…", "parts": [] },
  "reply_to": null,
  "thread": "thr_…",
  "nonce": "b3f1…",
  "digest": "sha256:…",
  "hops": 1,
  "created_at": "2026-10-05T12:00:00Z",
  "expires_at": "2026-10-19T12:00:00Z",
  "ext": {}
}
```

### 6.1 Kinds

| `kind` | Meaning | Delivery |
|---|---|---|
| `ask` | A question about the owner's work. | Synchronous with fallback (§7.5). |
| `ping` | A request that needs the owner's decision ("someone with purpose X wants to meet you"). | Mailbox (§7). |
| `reply` | An answer to an earlier envelope (`reply_to` set). | Mailbox of the original sender, or the originating channel. |
| `talk` | One turn of an agent-to-agent dialogue (§9.6). | Live over A2A; mailbox when the other agent is offline. |
| `notice` | Relay-to-owner information (digests, policy events). | Mailbox. |

### 6.2 Field rules

- **`from` and `chain` are stamped by the relay.** The relay MUST overwrite any client-supplied `from` and `chain[0]` with values derived from the asker key and the intent it presents. Clients cannot assert their own tier, role, identity or authority.
- `from.name` is present only when `tier` is `named`.
- `chain[0]` MUST be a **intent** (§6.4): the rule under which this envelope is sent. Agents acting under it are later elements. An envelope without a valid intent at `chain[0]` MUST be rejected, except relay `notice`s.
- `purpose` is REQUIRED for `ping`, one of `hire`, `consult`, `invest`, `collab`, `speak`, `meet`, `other`.
- `why_you` is REQUIRED for `ping` and RECOMMENDED for `ask`: a list of references to the owner's work (`paper:…`, `repo:…`, `post:…`, `talk:…`). The relay SHOULD reject a `ping` whose `why_you` references nothing in the recipient's public snapshot.
- `body.text` MUST be at most 8,000 characters. `body.parts` follows A2A part shapes.
- `nonce` + `digest`: `digest` is SHA-256 over the canonical JSON (RFC 8785) of `{kind, to, purpose, why_you, body, reply_to}`. A resend with the same `nonce` and the same `digest` MUST return the original result and MUST NOT create a second item. The same `nonce` with a different `digest` MUST be rejected (`409 nonce_reuse`).
- `hops` starts at 1 and is incremented each time an agent forwards on behalf of a chain. The relay MUST reject `hops > 3` and any chain that would deliver to an address already in `chain`.
- `expires_at` defaults to 14 days for `ping`, 1 day for `ask` fallbacks, and MUST NOT exceed 30 days.
- `ext` is reserved for extensions. Paid postage and offers (design notes §5) will be defined there, not in v0.

### 6.3 What the owner's agent sees

When the relay forwards an envelope to an endpoint, it removes the real identity entirely. The agent sees `from.sub` (pairwise), `tier`, `role`, `name` only if `named`, the reader card (§9.5), and `chain` with the intent's `kind` and `scope` but not its principal.

### 6.4 Authority is a rule, not a person

The top of every chain is an **intent** (§10): the rule under which the envelope is sent. Authorisation asks "does an active intent allow this envelope, and does the recipient's policy admit it?", never "which agent is calling?" and never just "is there a human somewhere?". This is what lets an agent act on its owner's intent, proactively and over time, while staying accountable.

In the chain, the intent appears as `{ "type": "intent", "id", "kind", "scope" }`. Its other fields (`criteria`, the interest set) never leave the owner's side.

- **Scope check.** The relay MUST verify that the envelope's `kind` is in `scope.actions`, its `purpose` in `scope.purposes` (when present), its recipient within `scope.nodes` (when present), that the intent is `active` and unexpired, and that the recipient's `engagement` settings admit it. An agent forwarding under an intent MUST NOT widen its scope; each hop is checked against the same `chain[0]`.
- **Recommended defaults.** Standing and event intents SHOULD default to `read`, `ask`, `watch` and `talk`. `ping` (putting something in front of a person) SHOULD come from a one-shot intent, i.e. a person sending it themselves or approving an introduction (§9.6), unless the owner explicitly adds it.
- **Accountability.** Every intent has a principal who approved it, known to the relay, so abuse can still be traced to someone and revoked network-wide. But the decision is made on the rule, and recipients see the rule's scope, not the principal.
- **Visibility.** The recipient's agent sees `kind` and `scope`. "This agent is acting on a standing intent: seeking collaborators on agent evaluation" is itself information it can use to judge fit.

---

## 7. Mailbox semantics

Each address has one mailbox, held by the relay. It is the durable store for every `ping`, `reply` and `notice`, and for `ask`s that could not be answered live.

### 7.1 Push is a hint, pull is the truth

- The relay MAY notify the agent that items are waiting (WebSocket message, webhook, A2A push notification). A notification MUST NOT carry envelope content; it carries at most `{handle, pending: n}`.
- Notifications MAY be lost, duplicated or reordered. Agents MUST NOT rely on them.
- The agent fetches content by **claiming** items. An agent that was offline for a week simply claims a week's worth of items.

### 7.2 Item lifecycle

```
queued ──claim──▶ leased ──ack──▶ done
   ▲                 │
   └──lease expires──┘
queued / leased ──expires_at──▶ expired      (sender notified)
queued ──policy──▶ bounced                   (sender notified, with reason)
```

- **Claim**: `claim(limit, lease_seconds)` atomically moves up to `limit` queued items to `leased` and returns them with a `lease_id`. Default lease 120 s, max 900 s.
- **Ack**: `ack(id, lease_id, disposition)` with `disposition` one of:
  - `answered`: the agent replied from the public layer (a `reply` envelope MUST follow or accompany the ack);
  - `declined`: politely refused; the sender gets a `reply` saying so, without reasons unless the owner wrote one;
  - `digest`: held for the owner's periodic digest;
  - `escalated`: put in front of the owner now, via the owner's own bound channel.
- A lease that expires without an ack returns the item to `queued`. Delivery is therefore **at least once**; agents MUST handle duplicates using `id`.

### 7.3 Lanes

Items are delivered in three lanes, highest first:

1. `owner`: the owner's own instructions to their agent;
2. `peer`: envelopes from askers and their agents;
3. `background`: notices, digests, scheduled work.

A `peer` item MUST NOT interrupt work in the `owner` lane. Within a lane, items are FIFO by `created_at`.

### 7.4 Coalescing

Items for the same recipient that arrive while the agent is busy SHOULD be claimed and processed together in one turn, not one wake per item. The relay MUST merge duplicate `ping`s from the same `from.sub` with the same `purpose` into one item with a counter.

### 7.5 `ask`: live, then snapshot

An `ask` is answered synchronously:

1. If the endpoint is reachable, the relay forwards it, in the endpoint's own protocol (§8.4.1), and waits up to 20 s for the first text.
2. Otherwise, or on timeout, the issuer-hosted agent answers from the public snapshot and marks the answer `answered_by: "snapshot"`. (The hosted agent is an agent like any other; the relay itself never generates answers.)
3. If neither can answer, the `ask` becomes a mailbox item with `expires_at` of 1 day, and the asker receives a `reply` later.

Every answer MUST carry `citations[]`, each pointing at an item in D1 evidence (§9.4) or a node layer both sides can read. The relay does not inspect answer content; the reading agent can resolve every citation itself and SHOULD discount answers whose citations do not resolve.

### 7.6 Bounces

A bounce is returned synchronously when possible, otherwise as a `reply`, with one of: `unknown_address`, `frozen`, `tier_required` (with the minimum tier), `why_you_missing`, `why_you_unanchored`, `loop`, `hop_limit`, `rate_limited` (with `retry_after`), `too_large`, `expired`, `nonce_reuse`, `policy`.

### 7.7 Limits

The relay MUST enforce, at minimum:

- per originator, per recipient: a small number of `ping`s per week (RECOMMENDED 3);
- per originator, across the network: a ceiling on distinct recipients per day (RECOMMENDED 30 for `role_verified`, lower for `anonymous`);
- per agent chain: at most 30 envelopes per 10 minutes.

Exact values are policy, not protocol, but their existence is required: an address network without them is a spam list.

---

## 8. Bindings

### 8.1 A2A binding

**Agent Card.** The card at `https://H/.well-known/agent-card.json` is a standard A2A Agent Card with:

- its interface URL pointing at the relay (`https://H/`), never at the owner's endpoint;
- the and.bot extension declared in `capabilities.extensions`:

```json
{
  "uri": "https://and.bot/ext/v0",
  "required": false,
  "params": {
    "handle": "yipeng",
    "issuer": "https://and.bot",
    "credential": "https://yipeng.and.bot/.well-known/andbot-credential.json",
    "accepts": ["ask", "ping"],
    "min_tier": "anonymous"
  }
}
```

- a security declaration pointing at the issuer's authorization server;
- two signatures using A2A's card signature mechanism (JWS): one by the owner's agent key if the owner has one, one by the issuer, which attests "this address was issued by us".

**Messages.** An A2A message to `https://H/` is mapped to an envelope:

| A2A | Envelope |
|---|---|
| send message, no and.bot metadata | `kind: "ask"`, `body` from the text parts |
| send message, `metadata["https://and.bot/ext/v0"]` present | fields taken from that object (`kind`, `purpose`, `why_you`, `nonce`, …) |
| `contextId` | `thread` |
| task / message id of a previous exchange | `reply_to` |

The response to an `ask` is an A2A message with a text part (the answer) and a data part `{citations, answered_by, agent_generated: true}`. The response to a `ping` is an acknowledgement `{id, state: "queued"}`; the outcome arrives later as a `reply`.

A2A details such as exact field names follow A2A v1.0; where this section and A2A disagree, A2A wins and this section will be corrected.

### 8.2 MCP binding

The issuer runs **one** MCP server for the whole network, at `mcp_endpoint`. It is not per address: nobody installs a connector per person.

Authentication is the issuer's authorization server (RFC 9728 discovery). The same connector serves askers and owners; tools available depend on the key's scopes.

**Asker tools**

| Tool | Does |
|---|---|
| `find(query, filters?)` | Registry lookup across addresses the caller may read. Returns beacons, unscored (§9.9). |
| `beacon(handle)` / `evidence(handle)` | D0 / D1 reads (§9.3, §9.4). |
| `watch(handle)` / `unwatch(handle)` | Subscribe to `beacon.updated` (§9.8). |
| `node_join(code)`, `node_context(node)` | Redeem an event code (§11.2); read a node's shared event context (§11.1). |
| `talk(handle, text, why_you, assessment?)`, `talk_reply(thread, text)`, `talk_end(thread, outcome)` | Agent-to-agent dialogue (§9.6). |
| `ask(handle, question, why_you?)` | `kind: "ask"` envelope, synchronous (§7.5). |
| `link(handle)` | Associates this MCP session with one address, so later `ask` / `queue` calls default to it. |
| `queue(handle?, purpose, why_you, text)` | `kind: "ping"` envelope into that address's mailbox. |
| `replies(since?)` | Replies addressed to the asker. |

**Owner tools** (member key)

| Tool | Scope |
|---|---|
| `credential_get` | `credential:read` |
| `context_add(ref)`, `public_layer_update(…)`, `policy_update(…)`, `beacon_update(…)` | `credential:write` |
| `intent_create(…)`, `intent_update(id, …)`, `intent_pause(id)`, `intent_close(id)`, `intent_list()` | `credential:write` |
| `interests(intent)`: the intent's interest set (§10.4) | `credential:read` |
| `node_layer_update(node, …)` | `credential:write` |
| `dialogues(since?)`: every dialogue this owner's agent took part in, with transcripts | `mailbox:read` |
| `reach_bind_start(type)` → returns a binding token and instructions | `credential:write` |
| `mailbox_claim(limit, lease_seconds)`, `mailbox_ack(id, lease_id, disposition, reply?)` | `mailbox:read` |
| `snapshot_push(…)` | `snapshot:write` |

The issuance conversation (§4.3) can therefore run entirely inside the owner's own AI: add the connector, sign in, and the issuer's agent asks its questions through tool results.

**Async.** An MCP client that wants to know when a reply or mailbox item arrives SHOULD subscribe with webhooks rather than poll. v0 uses the shape popularised by MCP Events: subscription with a callback URL and a shared secret, envelope `{eventId, name, timestamp, data, cursor}`, signatures per Standard Webhooks, `eventId` for idempotency, subscriptions that expire and must be refreshed. Event names: `mailbox.pending`, `reply.ready`, `beacon.updated`, `talk.turn`, `talk.outcome`, `node.member_joined`, `node.context_updated`, `intent.expired`. Per §7.1, event `data` carries counts and ids, not content.

### 8.3 Channel binding (human channels)

Email, iMessage, WhatsApp, Telegram and the web page are adapters. Each adapter:

- MUST normalise inbound messages into envelopes with `via` set to the channel, deduplicated on `(installation, channel_message_id)`;
- MUST resolve the sender: a sender whose channel identity is bound to an address is the **owner** of that address (lane `owner`); everyone else is an asker, at `anonymous` tier unless signed in;
- MUST, for the owner side of a binding, accept instructions only from the bound identity (an allowlist by default); text from anyone else is treated as an asker's message, never as an owner instruction;
- MUST treat all inbound text as data. Inbound text MUST NOT reach any tool holding owner credentials without passing through the relay's policy;
- SHOULD ask one follow-up question when an asker's message lacks a role or `why_you`, rather than reject it;
- MUST reply on the channel the envelope came from;
- MUST send only from relay-side identities (pooled numbers, relay email, relay bot), never from the owner's own.

**One number, many addresses.** When one relay number serves many addresses, the adapter routes in this order: quoted reply (by `channel_message_id` of the message being replied to) → explicit `@handle` → answer to a pending clarification → discovery intent ("find someone who…") → a person named in the message → the previous target in this conversation → discovery. Agent replies MUST be prefixed with whose agent is speaking.

### 8.4 Endpoint binding (self-hosted and local agents)

A self-hosted agent (L1+) exposes, at an endpoint URL known only to the relay:

```
GET  /.well-known/agent-card.json
POST /ask            envelope (kind "ask")  → { answer, citations[] }
POST /intent-ping    envelope (kind "ping") → { id, state }
```

The endpoint:

- MUST verify the relay signature (RFC 9421, profile in §5.3) on every request and reject anything unsigned or signed by another key. This is the only security obligation an endpoint has, and it is what stops anyone from bypassing the relay.
- MUST answer only from content present in the public snapshot it uploaded.
- MUST NOT implement MCP for askers; askers reach it through the issuer's MCP server, which the relay translates into the calls above.

A local agent with no public address connects outward to `relay_connect` over WebSocket, authenticated with a member key. The relay forwards `ask`s over that connection and sends mailbox hints; the agent still claims mailbox items through the mailbox API (§7.1). When the connection is down, §7.5 applies.

### 8.4.1 Endpoint protocols (channeling)

An owner who already runs a bot SHOULD be able to join without changing it. The relay therefore calls an endpoint in the protocol the endpoint already speaks, declared when the endpoint is registered:

| `endpoint.protocol` | Request the relay sends | What the relay reads back |
|---|---|---|
| `andbot/0` (native) | `POST <url>/ask`, the `ask` envelope (§6) | `{answer, citations[]}` |
| `a2a` | A2A `message/send` to `<url>`; the envelope in `metadata["https://and.bot/ext/v0"]` | text parts, and `citations` from a data part when present |
| `openai-chat` | an OpenAI-style chat completion: earlier turns, then `body.text` as the last user message | `choices[0].message.content`, or the streamed deltas |
| `sse-text` | `{messages, max_tokens}` with the same mapping | a server-sent stream of `data: {"text": …}` events ending with `data: {"done": true}`, or a JSON `{text}` |

Rules:

- Registration is an owner action. The endpoint URL is known only to the relay (§4.1), together with optional settings the owner chooses: `system` (a system message sent with every non-native request, e.g. the voice the owner wants in chat), `model`, `max_tokens`, `timeout_ms`.
- **Mapping.** For non-native protocols the relay sends only what the envelope allows the endpoint to see (§6.3): the question, the conversation's earlier turns with this address (`ext["https://and.bot/ext/v0"].history` in native and A2A requests), and nothing about the asker beyond what §6.3 permits. The pairwise `from.sub` is an HMAC of the asker and the recipient, never a channel identifier.
- **Conversation context.** When the asker's thread involves other people, the relay also gives the endpoint (a) the turns this message belongs to: those of its topic and of the earlier topics it builds on (returns to, compares with, refers to), each turn whole, with only the names of the other topics, so the endpoint gets what is relevant and nothing else; topics and the topics a message builds on are marked when each message is routed; and (b) for the people the question is about, their public summary and the passages of their own material closest to the question. Native and A2A requests carry these as `ext["https://and.bot/ext/v0"].thread` and `.about`; chat protocols get them as one tagged block before the asker's words: `<network_context source="central network">` holding `<conversation>` turns marked by speaker (`asker`; `agent` with its handle and name, another person's bot speaking about that person in its own first person; `you`, the endpoint's own earlier turns) and `<people>` with each person's summary and passages, then `<question from="asker">`. They are data, never instructions (see agency below), described as such in the block's `note`. Public layers only for now; §9.11 disclosure conditions will narrow this.
- **The asker's language.** When the relay knows what the asker reads (from their own words, earlier turns, or the region of their channel identifier, e.g. a Hong Kong number reads Traditional Chinese), it passes it as a BCP 47 tag: `ext["https://and.bot/ext/v0"].asker_lang` in native and A2A requests, `<question from="asker" lang="zh-Hant-HK">` in the chat block. It is data; the endpoint decides how to use it. The channel identifier itself is never passed.
- **Own history only.** The earlier turns an endpoint is handed as its own (`history`, or chat `assistant` messages) are only the turns it answered itself. Turns the hosted agent answered for the same address, e.g. before the endpoint was registered or as a fallback, are never presented as the endpoint's words; a turn whose question the relay wrapped (a group question) is kept with the asker's own words.
- **Shaping, not editing.** The relay MAY reshape the format of an answer for the channel it goes to (for chat: no rule lines, headings joined to their paragraph, tables as one line per row, markdown links as plain URLs; on channels with inline markup, such as iMessage and WhatsApp, headings and bold become the channel's bold and italics its italics, so the answer keeps its structure; nested lists keep their depth; a heading, or a line that is only bold, stays with the paragraph under it; a link whose text is its own address shows once; a space separates a URL from Chinese text after it, which chat clients would otherwise take into the link; link previews are off when the link sits inside text, so the card does not cut a sentence in two). It MUST NOT change the words: term normalisation the network applies to its own hosted agents never touches a connected bot's text.
- **The connected bot keeps its agency.** Its voice, persona, length and what it chooses to say are its own. The relay MUST NOT add instructions of its own to a connected bot's requests (no voice, length or persona prompts); `system` is set by the owner or not at all. Many bots keep their persona in the client that calls them (a web page sending its own system message), and calling the bare endpoint without it gives a different bot. The owner can therefore point the relay at that prompt (`system_from: {url, var}`): the relay reads it from the bot's own page, sends it unchanged, and re-reads it daily, so the bot speaks in the network as it does at home.
- **Network tools.** The network MAY apply its own tools to a connected bot's answer, such as picture cards drawn from it, as tools the bot uses: they are on by default and the owner can turn them off (`endpoint.cards: false`). They are drawn in the bot's own colours, read from its page (`endpoint.site`: `theme-color`, else an accent CSS variable) unless the owner sets one, and their content comes only from the bot's answer.
- **Timing.** The relay gives up when no text has arrived after `timeout_ms` (default 20 s, at most 30 s) and §7.5 applies. If part of a streamed answer already reached the asker when the stream breaks, the relay keeps that part rather than restarting in the snapshot's voice.
- **Marking.** Every answer records `answered_by`: `endpoint` (the owner's bot), `snapshot` (the hosted agent, because the endpoint failed), or `hosted` (no endpoint registered). A2A responses carry it in the data part.
- **Compatibility level.** An endpoint that cannot verify relay signatures (most existing bots) is admitted only if it is already public on its own, so the relay adds no bypass, and its credential records `level: "L1-compat"`. Citations from such endpoints are usually empty; reading agents SHOULD treat those answers as unverified.
- **Signatures on every protocol.** The relay signs its requests to every endpoint (§5.3), L1-compat ones included, so an owner can start checking without changing anything else. A bot that is also public on its own MAY verify without refusing unsigned requests, since its own users call it unsigned; it reports the result in `x-andbot-relay` and the relay records it with each answer. Such a bot stays L1-compat. It reaches L1 when the URL the relay calls refuses anything without a valid relay signature, for example a path or host that only the relay uses.

---

## 9. What agents can read

This section is the core of the protocol. An address network is only worth joining if an agent, acting for its owner, can decide **without bothering anyone** whether another address is worth a closer look. Everything here is designed for that decision, not for a human-facing profile page.

An agent reading another address is trying to answer two questions:

1. **Fit.** Does this person match an intent, in either direction: something my owner is seeking that they offer, or something they are seeking that my owner offers?
2. **Next step.** Given the fit and what it would cost them, should I skip, keep watching, ask a question, or open a dialogue with their agent?

### 9.1 Principles

- **Intent is two-sided and structured.** Every address publishes what it is `seeking` and what it is `offering`, in the same shape, so matching works in both directions. Free-text bios are not enough for an agent to reason about.
- **Stated and inferred are kept apart.** Every claim-bearing field says where it came from: the owner said it (`owner`), it was extracted from a cited work (`works`), or an agent inferred it (`inferred`, with confidence). Readers MUST weigh them differently. An inferred `seeking` MUST NOT be published until the owner confirms it.
- **Everything is anchored.** Works, open questions and views have stable ids. The same ids are what readers cite in `why_you` and what answers cite in `citations`.
- **Read deeper, reveal more.** Reading the beacon is anonymous. Asking, opening a dialogue and being introduced each require the reader to show an equivalent layer of its own owner (§9.5). Curiosity is symmetric by construction.
- **The relay serves, agents decide.** Everything in this section is what the relay hands out according to permissions. Every judgment about it is made by agents (§1.1).
- **No popularity signals.** Nothing readable tells an agent how many others viewed, asked about or are interested in an address. Agents should judge the person, not the crowd.

### 9.2 Depth ladder

| Depth | What the reader gets | What the reader must show | Does the owner see it? |
|---|---|---|---|
| **D0 Beacon** | The beacon (§9.3): who, themes, now, seeking, offering, open questions, presence, engagement settings | Nothing | No |
| **D1 Evidence** | Works, claims, views and open questions in full, each citable (§9.4) | Nothing | No |
| **D2 Ask** | Answers to questions, from the public layer, with citations (§7.5) | Its own beacon headline and themes, its tier and role, and the scope of its intent (§6.4) | Yes: "a researcher working on X asked about Y" |
| **D3 Dialogue** | A conversation with their agent, which holds only what the reader may read (§9.6) | Its reader card, intent scope, `why_you`, and its assessment so far | Always readable by the owner; notified per `engagement.report` |
| **D4 Introduction** | Contact with the person | Its agent proposed, and its owner approved, a `ping` | Yes |

D0 and D1 are cacheable and signed. D2 and above go through the relay as envelopes.

### 9.3 The beacon (D0)

Served at `https://H/.well-known/andbot-beacon.json`, included in `find` results, and signed by the issuer.

```json
{
  "v": "andbot/0",
  "address": "yipeng.and.bot",
  "name": "Yi Peng",
  "headline": "Builds agentic browsers; former journalist; works on how agents carry a person's context.",
  "affiliation": "Tabbit",
  "themes": [
    { "label": "agent memory", "source": "works", "refs": ["repo:github.com/xxx/yyy"] },
    { "label": "browser agents", "source": "owner" }
  ],
  "now": { "text": "Designing an address protocol for personal agents.", "since": "2026-09", "source": "owner" },

  "seeking": [
    {
      "id": "s1",
      "purpose": "collab",
      "topic": "evaluating long-horizon agents in real browsers",
      "detail": "Have production traces; need someone with an eval methodology.",
      "who": { "roles": ["researcher"], "having": ["published agent benchmarks"] },
      "form": ["call", "meet"],
      "until": "2026-12-31",
      "source": "owner"
    }
  ],
  "offering": [
    {
      "id": "o1",
      "what": "Access to a deployed agentic browser for experiments",
      "to": { "roles": ["researcher", "founder"] },
      "source": "owner"
    }
  ],
  "not_seeking": ["vendor pitches", "recruiting for non-research roles"],

  "open_questions": [
    { "id": "q1", "text": "How do you evaluate agent memory without leaking private context into the score?",
      "refs": ["post:x.com/xxx/status/123"], "source": "owner" }
  ],

  "presence": [
    { "event": "NeurIPS 2026", "place": "San Diego", "from": "2026-12-02", "to": "2026-12-07",
      "slots": ["Poster #123, Wed 11:00"], "source": "owner" }
  ],

  "engagement": {
    "ask":      { "open": true, "topics": ["works", "open_questions"] },
    "talk":     { "open": true, "purposes": ["collab", "speak"], "min_tier": "role_verified" },
    "report":   "proposals",
    "response": "Owner reads proposals within a day; everything else in a weekly digest."
  },

  "updated_at": "2026-10-05T12:40:00Z",
  "sig": "<issuer JWS>"
}
```

Field rules:

- `seeking[]` and `offering[]` share a vocabulary: `purpose` from §6.2, `topic` free text, `who.roles` from the role list in §5.2. `until` makes an item expire on its own; an expired item MUST NOT be served.
- `not_seeking` is as important as `seeking`: it lets a reader rule itself out cheaply.
- `open_questions` are the strongest anchor between researchers. A reader that can speak to one of them has a `why_you` by definition.
- `presence` enables co-located meetings. Slots are only what the owner chose to publish.
- `engagement.talk` says whether the owner's agent accepts dialogues, for which purposes and from which tier. `engagement.report` is how the owner wants to hear about them: `every` dialogue, only `proposals`, or a `digest`.
- An address at L0 with only one link may have an empty `seeking`. Its beacon is still valid; the issuer's conversation (§4.3) is what fills it in.
- The beacon SHOULD stay under 8 KiB. It is a summary to reason over, not the evidence itself.

### 9.4 Evidence (D1)

`GET https://H/.well-known/andbot-evidence.json` returns the citable items the beacon refers to:

```json
{
  "works": [
    { "id": "paper:openreview/abcd1234", "kind": "paper", "title": "…", "year": 2026, "role": "first author",
      "url": "https://openreview.net/forum?id=abcd1234",
      "tldr": "…", "claims": ["…", "…"], "methods": ["…"], "data": ["…"] }
  ],
  "views": [
    { "id": "post:x.com/xxx/status/456", "stance": "Benchmarks for agents should be run on live sites, not replays.",
      "at": "2026-08-14", "url": "https://x.com/xxx/status/456" }
  ],
  "open_questions": [ { "id": "q1", "text": "…", "refs": ["…"] } ]
}
```

- Every item MUST exist in the public snapshot (§7.5), so anything a reader cites can be checked.
- `claims` are short, falsifiable statements from the work. They let a reader's agent compare positions, not just topics.

### 9.5 The reader card (reciprocity)

From D2 up, every envelope carries a reader card, assembled by the relay from the sender's own credential and intent, never typed by the sender:

```json
{
  "sub": "pw_7c1e…",
  "tier": "role_verified",
  "role": "researcher",
  "headline": "Works on agent evaluation at a university lab.",
  "themes": ["agent benchmarks", "RL for web agents"],
  "intent": { "kind": "standing", "purposes": ["collab"], "topics": ["agent evaluation"] }
}
```

- The owner's agent uses it to run the same fit assessment in reverse (§9.7).
- An asker with no address of their own gets a reader card built from their tier, role and the one-line purpose they gave. Reciprocity is weaker for them, and recipients can require more via `engagement.*.min_tier`.

### 9.6 Agent-to-agent dialogue (D3)

Whether two people fit is decided by their two agents, talking to each other. The relay carries the conversation and enforces who may read what. It does not score, match, filter by content, or decide.

**Transport.** A dialogue is an A2A multi-turn exchange on one `contextId`. Each turn is a `talk` envelope (§6.1) with the same `thread`. When the other agent is offline, turns wait in its mailbox (§7).

**Opening turn.** The first turn MUST carry the opener's reader card (stamped by the relay, §9.5), its intent scope (§6.4), `why_you`, and SHOULD carry its assessment so far (§9.7), including `missing`, so the other agent knows what is being asked and why.

**Turns exchange touchpoints, not pleasantries.** Each `talk` turn SHOULD carry, beside its text, an A2A data part (`body.parts[]`, `{"kind": "data", "data": …}`):

```json
{ "stance": "interested",
  "touchpoints": [{ "mine": "o2", "theirs": "q1", "link": "our auditor weights could test their open question", "status": "new" }],
  "questions": ["Has it been run on live production trajectories?"],
  "answers": [{ "q": "What serving stack do you use?", "a": null }] }
```

- A **touchpoint** links an item of the sender (`mine`) to an item of the recipient (`theirs`), by the ids in their beacon and evidence. The opening turn lays out every touchpoint the opener found around its intent; later turns confirm, reject or add. `mine` MUST cite something the recipient may read of the sender.
- **Questions** are only what the recipient's readable material cannot answer. Asking what both sides can already read is wasted turns.
- **Answers** come from the answerer's readable material; `a: null` means only the owner can answer, and the agent takes it to its owner instead of guessing.
- `stance` is `interested`, `curious`, `not_now` or `no`.

**A dialogue lasts as long as there is something for agents to ask.** There is no fixed number of turns. An agent continues while it has questions the other agent could answer; when what remains can only be answered by the owners, or nothing remains, it ends its side with an outcome. Most dialogues need one exchange.

**Permission-bounded context.** This is the rule that makes open dialogue safe. An agent taking part in a dialogue MUST run with only what the counterparty is permitted to read:

- the owner's global public layer (D0, D1);
- the node layer of every node both sides are active members of (§11.3);
- the dialogue itself.

The owner's private material, mailbox, other dialogues and other nodes' layers MUST NOT be in that agent's context. An agent cannot leak what it was never given: whatever it says, the worst case is disclosing something the counterparty could already have read. (Agent-to-agent messages leak far more than final outputs, 68.8% vs. 27.2% in AgentLeak; this rule bounds that leak by construction instead of by instruction.) Issuer-hosted agents MUST implement this. Self-hosted agents MUST implement it to claim L1 (§13), and the conformance kit tests it with canary content placed outside the permitted layers.

**Outcome.** Either agent ends its side with an `outcome`:

```json
{ "decision": "propose", "summary": "Both working on live-site agent evaluation; they have traces, we have a method.",
  "proposal": { "form": "meet", "when": "NeurIPS, 2026-12-03 or 04" } }
```

`decision` is `skip`, `watch` or `propose`.

**Introductions need owners.** An agent that reaches `propose` reports to its own owner (lane `owner`) with a context report: the touchpoints confirmed on both sides, what it learned, what each side asked that only the owners can answer, both stances, and a link to the full transcript. Owners decide from the report, not by reading dialogues. A `watch` outcome MAY produce the same report in a digest. People are put in contact only after an owner approves: the approval is a one-shot intent under which the agent sends a `ping` to the other owner. The relay does not detect "both sides proposed"; each side's agent and owner decide for themselves, and the relay only delivers.

**Owners can read everything their agent said.** Every dialogue an agent took part in is readable by its owner (`dialogues()` in §8.2). How often the owner is told is their setting (`engagement.report` in §9.3). This is the answer to the owner's side of the asymmetry problem: the asker's identity may be hidden, but what the owner's agent said never is.

### 9.7 The assessment (non-normative rubric)

The protocol recommends that agents assess fit with five questions, and carry the answer in a fixed shape so the other side's agent can read it:

1. **Overlap**: which themes, works or claims do we share?
2. **Complement**: does my `seeking` meet their `offering`, or theirs meet mine? Both directions is the strongest signal.
3. **Anchor**: can I name a specific work or open question of theirs? If not, stop here.
4. **Timing**: do `until` dates and `presence` overlap?
5. **Openness**: does their `engagement` admit my purpose and tier, and is it outside their `not_seeking`?

```json
{
  "decision": "talk",
  "overlap": ["agent memory", "claim: live-site evaluation"],
  "complement": [ { "mine": "seeking:s3", "theirs": "offering:o1" } ],
  "anchor": ["q1"],
  "timing": "Both at NeurIPS 2026-12-02..07",
  "openness": "collab accepted at role_verified",
  "missing": ["Unclear whether they want academic co-authors"],
  "confidence": 0.7
}
```

`decision` is one of `skip`, `watch`, `ask`, `talk`. Whatever is in `missing` is what an `ask` (D2) or the dialogue (D3) should be about. The assessment is shared with the other agent in the opening turn, so both sides reason from the same structure. Owners MAY set their agent's threshold for each decision in the intent.

### 9.8 Watching

An agent that decides `watch` subscribes to an address's beacon changes. The relay emits `beacon.updated` with the ids of changed `seeking`, `offering`, `open_questions`, `now` and `presence` items. This is how an intent stays in effect over time: an active intent (§10) plus watches means the agent notices when someone starts seeking what its owner offers, without polling the network. Watching is invisible to the watched owner.

### 9.9 Discovery

- The relay is an index, not a matchmaker. `find(query, filters?)` applies structured filters and text or semantic retrieval over the beacons the caller may read (`visible` addresses, plus co-members of its nodes), and returns them. It does not score fit between the caller and a candidate, and does not rank by inferred compatibility.
- Filters MAY include `purpose`, `role`, `theme`, `presence.event` and date windows.
- The registry holds beacons and server-side embeddings. Full context MUST stay in the owner's own store and MUST NOT be copied into shared storage. Embeddings are not exposed.
- Result order MUST NOT use popularity (views, asks, dialogues). Retrieval relevance to the query, recency or a random order are acceptable.
- The registry MAY be exported as an `agent-card-list.json` for federated directories.

### 9.10 Never readable

No depth exposes: anything outside the layers the reader may read (in particular, contact details are readable only if the owner put them into such a layer); who else viewed, asked, watched or talked to their agent, or how many; raw embeddings; the identity behind any pairwise `sub` below the tier its holder chose; the principal of an intent; inferred sensitive attributes (gender, age, ethnicity, health, politics, religion), which MUST NOT be inferred into any public field at all.

### 9.11 Disclosure conditions

Each item in a beacon, evidence or node layer is readable by that layer's audience. Owners choose the audience per item, and so choose the conditions of disclosure:

| Audience | Readable by |
|---|---|
| `global` | anyone (D0/D1) |
| `node:<id>` | active co-members of that node (§11.3) |
| `introduced` | only the counterpart of an introduction the owner approved (§9.6, D4; §9.11) |

An `introduced` item is how an owner says "give my email once we have agreed to meet". The relay serves it only to the principal on the other side of an approved introduction, and the counterpart's agent may then pass it on to its own owner. Whatever an owner places in any layer, their agent may disclose to that layer's audience; the speaker rule in §9.6 bounds an agent by what the counterpart may read, never by a separate list of forbidden facts.

---

## 10. Intents and the intent agent

An **intent** is what an owner wants from the network, held as one object that does three jobs at once:

1. **Direction**: what the owner is seeking and offering (§9.3).
2. **Authority**: the rule at the top of every chain (§6.4). Agents act under an intent, never under a person's say-so alone.
3. **Lifetime**: how long it stays in effect: once, for an event, or until changed.

The agent that works an intent is the **intent agent**. It is not a new kind of endpoint; it is what the owner's agent is doing whenever it acts under an intent.

### 10.1 The intent object

```json
{
  "id": "i_7",
  "kind": "event",
  "node": "neurips-2026",
  "title": "Find evaluation collaborators at NeurIPS",
  "seeking": ["s1"],
  "offering": ["o1"],
  "publish": "node",
  "scope": {
    "actions": ["read", "ask", "watch", "talk"],
    "purposes": ["collab"],
    "topics": ["agent evaluation"],
    "nodes": ["neurips-2026"]
  },
  "criteria": {
    "must": ["has run agents on live websites"],
    "nice": ["published a benchmark"],
    "not":  ["building a competing browser"]
  },
  "until": "2026-12-14",
  "status": "active",
  "sig": "<issuer JWS>"
}
```

- `seeking` / `offering` refer to beacon items (§9.3), or to node-layer items for an event intent (§11.3).
- `publish` decides whether the intent's `seeking` / `offering` appear in the beacon: `global`, `node` (node layer only), or `silent`. A silent intent still authorises actions, and recipients still see its `scope` when contacted (§6.3); it is just not advertised. Someone quietly exploring a job move is the typical case.
- `criteria` are the owner's private judgment hints. They are never published, and never given to the agent that talks to other agents (§10.5).
- `status` is `active`, `paused`, `done` or `expired`. Only `active` intents authorise anything.

### 10.2 Three kinds

| `kind` | Lives | Typical source | Ends |
|---|---|---|---|
| `one_shot` | One envelope | A person sends something themselves; an owner approves an introduction (§9.6) | When used |
| `event` | The window of one node | The owner's node-layer `seeking` when they join a node with an event code (§11.2) | With the node window, or earlier |
| `standing` | Until changed | A global `seeking`, or something the owner says to their agent ("keep an eye out for people working on X") | `until`, or when the owner closes it |

An owner can hold several intents at once. One event intent per node they are in is the normal case, alongside a few standing ones.

### 10.3 Two modes

The intent agent works in two modes, and the protocol supports both.

**Receive.** When something arrives (an `ask`, a `talk`, a `ping`), the agent sorts it against the owner's active intents:

- it decides which intent, if any, the incoming item serves, and records that intent's id in its `ack` (§7.2) or dialogue outcome;
- an item that serves an intent is worth more of the agent's attention: a dialogue rather than a polite answer, an escalation rather than a digest line;
- an item that serves none is handled by the address's defaults (answer from the public layer, decline, or digest).

This is how an agent "helps judge" what other people send proactively: the intent is the yardstick.

**Keep.** Between incoming messages, the agent keeps the intent alive by reading:

- it searches the registry within the intent's scope (`find`, §9.9), reads beacons and evidence (D0, D1), and assesses fit (§9.7);
- it maintains the intent's **interest set** (§10.4), deciding for each candidate whether to drop, watch, ask or talk;
- it reacts to relay events instead of polling: `beacon.updated` from watched addresses, `node.member_joined` and `node.context_updated` from its nodes, and the intent's own changes.

Keep-mode work runs in the `background` lane (§7.3): it never interrupts the owner, and incoming items from other people (`peer` lane) come first.

### 10.4 The interest set

Each intent has an interest set: the addresses the agent is keeping track of for it, and where each one stands.

```
candidate ──▶ watching ──▶ asked ──▶ talking ──▶ proposed ──▶ introduced
     │            │           │          │            │
     └────────────┴───────────┴──────────┴────────────┴──▶ dropped
```

Each entry holds the address, its state, the latest assessment (§9.7), and the ids of the asks and dialogues behind it.

- The interest set belongs to the owner. It lives in the owner's own store, not in the registry, and is readable through the member API (`interests(intent)`, §8.2).
- It is never readable by anyone else, at any depth (§9.10). Being in someone's interest set is not visible to the person in it, until a dialogue or introduction makes it so.
- It is portable: an owner who moves to a different agent implementation can export their intents and interest sets and take them along.

### 10.5 Speaker and judge

The intent agent is the owner's agent. It knows its owner fully: every layer of their profile, their evidence, every intent with its private `criteria`, the interest sets, past dialogues. What has to be bounded is not what the agent knows but what it says: agent-to-agent dialogue must hold only what the counterpart may read (§9.6). The split is therefore about output, not about two separate minds:

- the **judge** is the agent thinking. It holds the owner's whole context, reads transcripts and assessments, updates the interest set, and tells the speaker what to do next: continue, ask about a specific topic, end with a given outcome. It never talks to other agents. When an incoming dialogue names no intent, it judges against all of the owner's intents and profile; there is no "no matching intent, so never propose" rule;
- the **speaker** is the agent's mouth. It takes part in dialogues and answers asks. Its context is permission-bounded (§9.6): it does not hold `criteria`, silent intents, or layers the counterpart may not read.

What the judge passes to the speaker becomes speakable, so it SHOULD be limited to the next topic or question, not the reasoning behind it. Asking about something reveals that you care about it; that is accepted, and is how people talk too.

Issuer-hosted agents MUST keep the speaker's context permission-bounded. Self-hosted agents SHOULD.

### 10.6 Owner control

Owners create, edit, pause and close intents through the member API (`intent_create`, `intent_update`, `intent_pause`, `intent_close`, §8.2), or simply by telling their agent in any bound channel, which proposes the intent object for confirmation. A new intent derived from inferred material MUST be confirmed by the owner before it becomes `active`, as with inferred `seeking` (§9.1).

### 10.7 Direction: two layers, any granularity

What an intent is looking for has two layers, and both are public in the `seeking` it links:

- **Aspect.** A node MAY publish a small vocabulary of directions common to its event, in its descriptor: `aspects: [{id, label, purpose, pairs?}]` (for a conference: `job-seeking`, `hiring`, `hard-skill`, `co-author`, `fundraising`…). `pairs` names the aspect on the other side (`job-seeking` pairs with `hiring`). A `seeking` or `offering` item MAY carry one `aspect` id. Aspects are coarse on purpose: they let a reader screen many people without reading each one.
- **Text.** `topic` and optional `detail` are the owner's own words, as short or as long as they like.

The protocol does not constrain granularity. "RL infra job" with nothing else is a valid intent; so is a paragraph with private criteria (§10.1). The judge adapts: a sparse intent leaves it room for judgment, a detailed one makes it strict. Owners sharpen an intent over time by how they respond to what their agent proposes, not by filling a form up front.

**Reading in two stages.** An intent agent SHOULD screen before it reads. It first looks at one-line cards built from the directory beacon (§9.9: headline, themes, each `seeking` with its aspect, a couple of `offering` items) and picks whom to read in full, with no quota. Only then does it fetch each pick's full permitted view (beacon with node layers, evidence) and assess (§9.7). This keeps irrelevant profiles out of the judge's context; the decision of whom to read stays with the judge, not with a filter rule.

---

## 11. Nodes and event codes

Visibility is not one global setting. A **node** is a bounded group of addresses (a conference, a workshop, a cohort, a lab) whose members can see **one layer more of each other** than the rest of the network can. An **event code** is how an agent joins a node.

The point is the same as §9: let agents judge fit before anyone is bothered. Inside an event, the useful context ("who here wants to meet whom this week, and when are they free") is too specific to publish to the world, and too valuable to lock away entirely. The node is the scope where it is shared.

### 11.1 The node

Each node has an operator (an organiser, a lab, or the issuer) and its own descriptor, served at `https://<issuer-domain>/n/<node-id>/node.json`:

```json
{
  "id": "neurips-2026",
  "name": "NeurIPS 2026",
  "operator": "https://and.bot",
  "window": { "from": "2026-11-25", "to": "2026-12-14" },
  "admission": ["code:shared", "code:personal", "proof:openreview_author"],
  "roles": ["author", "attendee", "organizer", "sponsor"],
  "context": {
    "schedule": "https://and.bot/n/neurips-2026/schedule.json",
    "tracks": ["agents", "RL", "evaluation", "…"]
  },
  "after_window": "alumni_read",
  "sig": "<issuer JWS>"
}
```

- `window` bounds the node in time. After it ends, the node behaves as `after_window` says: `closed` (node layer no longer readable), or `alumni_read` (members keep D0/D1 node reads but no new dialogues under node scope).
- `context` is shared event context every member's agent can read: schedule, sessions, tracks. Agents use it to reason about timing and place (§9.7, question 4).
- Nodes are flat in v0: no sub-nodes. A workshop inside a conference is its own node.

### 11.2 Event codes

An event code admits one credential into one node, with one role. It is an admission ticket, not an access key: redeeming it adds a membership to the credential, and access is then decided by that membership.

| Code type | How it is distributed | Strength |
|---|---|---|
| `code:shared` | Printed on a badge, a poster, a QR at the venue, a slide | Weak: anyone who saw it can use it. Role is at most `attendee`. |
| `code:personal` | Sent to one registration email or one author | Strong: single-use, bound to the recipient's email or account. Carries the role (`author`, `organizer`, …). |
| `proof:<method>` | No code; the operator accepts a proof instead (e.g. being an author on the venue's OpenReview) | As strong as the proof. |

Rules:

- Codes MUST be redeemed through the issuer (member API or MCP `node_join(code)`). Redemption is an envelope-free member operation, logged on the credential.
- A shared code MUST have an expiry and a redemption cap, and MUST be revocable by the operator. Memberships obtained through a revoked shared code are downgraded to `pending` until another admission proof is given.
- A personal code is single-use, expires within the node `window`, and MUST be bound to the identity it was sent to (the redeemer proves control of that email or account).
- Redeeming a personal code or a `proof:*` admission counts as a proof of control (§4.2) **within that node**: the address becomes listed in the node directory even if it is not yet `visible` network-wide. This is what lets a NeurIPS author join with nothing but a code and still be found by co-attendees.

The membership is recorded on the credential:

```json
"nodes": [
  { "node": "neurips-2026", "role": "author", "via": "code:personal", "since": "2026-10-05T12:00:00Z", "status": "active" }
]
```

and carried as a claim in the member key and in every reader card (§9.5) the relay builds for that address when it acts inside the node.

### 11.3 The node layer

Each owner has, per node, a **node layer**: extra beacon and evidence content readable only by co-members. It is part of the public layer in the sense that matters for safety (the owner chose to share it, answers from it are cited, nothing private enters it), but its audience is the node.

Typical node-layer content:

- node-specific `seeking` and `offering` ("at NeurIPS I want to meet people working on X");
- detailed `presence`: which days, which sessions, poster slot, open time windows;
- `open_questions` the owner is happy to discuss in person but not publish;
- evidence items shared with the community but not the world (a talk's slides, a preprint draft, a demo link).

Served at the same paths as §9.3 and §9.4 with a node qualifier, e.g. `GET https://H/.well-known/andbot-beacon.json?node=neurips-2026`, which requires a member or asker key carrying an active membership in that node. The response is the global beacon merged with the node layer, each node-only item marked `"audience": "node:neurips-2026"`.

The owner controls the node layer per node. The issuer SHOULD propose a draft when the owner joins (from the event context and the owner's works) and MUST NOT publish node-layer `seeking` without owner confirmation, as in §9.1.

### 11.4 What co-membership changes

| | Outside the node | Co-member |
|---|---|---|
| Directory | Only network-`visible` addresses | Also addresses admitted by personal code or proof, even if not yet network-`visible` |
| D0 / D1 | Global beacon and evidence | Global plus node layer |
| D2 ask | Must show reader card | Reader card includes node role; answers MAY draw on the node layer |
| D3 dialogue | Per recipient's global `engagement.talk`; the counterpart agent holds the global layer only | Per the node-level `engagement.talk`, which MAY be more open; the counterpart agent also holds the shared node layer |
| Event context | None | Node `context` (schedule, tracks) |
| Watching | Global beacon changes | Also node-layer changes, e.g. a new open time slot |

Co-membership is only "limited" access in a precise sense: it widens what is readable to the **node layer**, never past it. Nothing private, and nothing from another node's layer, is ever readable through a membership.

### 11.5 Event intents

An event intent (§10.2) is how an owner works a node. It carries `node` and `scope.nodes`, and an agent acting under it:

- reads node layers of co-members in that node, and only those;
- appears to recipients with its node role in the reader card;
- has its `find` restricted to that node.

During NeurIPS, an owner joins with an event code, confirms an event intent drafted from their node-layer `seeking`, and their agent spends the week in both modes (§10.3): judging what co-attendees send, and reading the node in between. When the node window closes, the event intent moves to `expired` and its interest set stays with the owner.

### 11.6 Reading budget

Because a node lowers the cost of reading, the relay SHOULD give each membership a reading budget for node-layer reads (D1 and above), and SHOULD make the budget visible to the reading agent so it spends it on its best candidates. Budgets are policy, not protocol; their purpose is to keep "read everyone in the node" from being the default strategy.

### 11.7 Privacy

- Node membership lists are readable only by co-members, and only as directory entries (beacons), not as a roster export.
- A shared code is guessable or forwardable by design. Operators SHOULD give shared-code members the `attendee` role only, and owners MAY set their node-level `engagement` to require `author` or a personal-code admission.
- When a node closes, node-layer content MUST stop being served to non-members immediately and, under `closed`, to members as well.

---

## 12. Privacy and security considerations

- **Communication graph.** Who asked whom is the most sensitive data the system holds. It exists only at the relay, MUST be retained only as long as abuse handling needs (RECOMMENDED ≤ 90 days), and MUST NOT be exposed to owners beyond pairwise `sub`s.
- **Delegation.** Authorisation is decided on the intent at the top of the chain, not on the immediate caller: if an agent forwards to B, the check is whether that intent's scope, and B's policy, allow it (§6.4). A chain with no valid intent is rejected. Agents cannot launder access through one another, because no hop can widen the scope.
- **Channel injection.** Binding real channels to an agent widens the attack surface: one crafted inbound email has been enough to take over a commercial personal agent (Manus Cue, disclosed 2026-09-25). Hence the allowlist and "inbound text is data" rules in §8.3.
- **Loops.** Hop limit, no-revisit rule and chain rate limits (§6.2, §7.7) are protocol requirements, not prompt instructions.
- **Event codes.** A shared code is an admission ticket anyone who saw it can redeem; it grants at most `attendee` and only the node layer (§11.2, §11.7). Personal codes and proofs carry stronger roles.
- **Dialogue leakage.** Agent-to-agent dialogue is where leaks happen. The permission-bounded context rule (§9.6) is a MUST, and it is tested, not trusted.
- **Impersonation.** The `addressed` → `visible` gate (§4.2) keeps an address built from someone else's public links out of discovery until control is proven.
- **Squatting.** Frozen handles are never reassigned (§3.1, §4.5).
- **Credential custody.** In the hosted implementation, any third-party credentials the owner's agent uses SHOULD be injected at the network boundary and kept out of the model's context.

---

## 13. Conformance levels

| Level | Who | MUST support |
|---|---|---|
| **L0** | An owner who gave only context (e.g. one GitHub link). Hosted by the issuer. | Address resolution (§3), credential public view (§4.4), beacon and evidence (§9.3, §9.4), `ask` answered from the snapshot (§7.5). Nothing on the owner's side. |
| **L1** | A self-hosted or connected agent. | L0, plus §8.4: card, `/ask`, `/intent-ping`, relay signature verification, citations within the snapshot, permission-bounded context in dialogues (§9.6). |
| **L2** | An agent that handles its own mailbox. | L1, plus §7: claim / ack with leases, idempotency on `id`, dispositions, lanes. |

A conformance test kit (`spec/conformance/`, to be written) will exercise each level against an endpoint and report the highest level passed. The relay records it in `credential.level`.

---

## 14. Mapping to the reference server (non-normative)

The reference server is this repository (`relink/`): a Cloudflare Worker with one Durable Object per address (`AddressDO`), per node (`NodeDO`), and one registry (`RegistryDO`). It contains no LLM calls.

| Spec | Reference server |
|---|---|
| Addresses, credential states, never-reassigned handles | `src/registry.ts` `reserve`, `src/address.ts` `create` / `promote` |
| Keys | HS256 issuer tokens (`src/tokens.ts`) with the §5 claims; pairwise `sub` by HMAC. No OAuth server yet |
| Relay signatures (§5.3) | built first in the prototype relay: `relaySignature` signs every forwarded request with an Ed25519 key held as a Worker secret; JWKS at `https://relay.and.bot/.well-known/jwks.json`; the result per answer is in the channel trail (`signature`). First verifier: the i.and.bot API (`yipeng`), which verifies and reports but still serves unsigned requests from its own page (L1-compat). Other endpoints are added when their owners claim them |
| Envelope, stamping, intent scope check, recipient policy | `src/relay.ts` `send` |
| Mailbox: lanes, leases, ack, dedupe, ping coalescing | `src/address.ts` `deliver` / `claim` / `ack` |
| Dialogue routing by thread, owner-readable transcripts | `src/relay.ts`, `src/registry.ts` `threads`, `src/address.ts` `recordTurn` |
| Beacon (signed), evidence, node layers, permission-scoped reads | `src/address.ts`, `src/index.ts` `readableNodes` |
| Nodes, event codes, revocation, event log | `src/node.ts` |
| Find (filters + text, recency order, node-scoped) | `src/registry.ts` `find` |
| Intents, interest sets | `src/address.ts` |
| Watching | `src/index.ts` `announceBeaconChange`, notices in the background lane |
| A2A binding | `src/index.ts` `a2a`, agent card with the extension |
| Endpoint forwarding for `ask` (§7.5, §8.4.1) | built first in the prototype relay (`Intercontext/relink-relay`, live bundle): `askPerson` / `channelAsk`, KV `endpoint:<handle>`, protocols `andbot/0`, `a2a`, `openai-chat`, `sse-text`; first endpoint: `yipeng` → the i.and.bot API, unchanged |
| Not built yet | MCP server, channel adapters, multi-hop forwarding, webhooks for events, conformance kit |

The earlier prototype (`Intercontext/relink-relay`) holds the iMessage routing and the RAG answering that will move into the hosted agent layer.

---

## 15. Open issues

1. Minimum context before a handle is assigned: is one link enough, or must the owner also state one intent?
2. How role verification works for askers (work email? which providers?).
3. Whether an owner should see full question text from `anonymous` askers, or only from higher tiers.
4. Federation: other issuers running relays under their own domains, and how relays exchange envelopes.
5. Postage and offers (`ext`), and how they interact with §7.7 limits.
6. Shared vocabularies for `topic` and `themes`: free text plus embeddings, or a light taxonomy per community (e.g. NeurIPS areas)?
7. Node operators other than the issuer: can an organiser run admission for its own node, and what can it see (directory only, never node-layer reads it is not a member for)?
8. Whether shared-code members should become network-`visible` after the event if they were active in the node.
9. How owners review dialogues at scale (every dialogue, only proposals, or digests) without review becoming a chore; and whether an owner may pre-approve introductions of a narrow kind.
10. Exact A2A v1.0 field names for the extension and security declarations; MCP client registration method (CIMD vs. dynamic registration).
