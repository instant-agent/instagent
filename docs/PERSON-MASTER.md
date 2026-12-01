# Person master table

Step 1 of the data-layer work from the 11-29 review (`~/Desktop/NeurIPS 2026/数据表整体设计review-1129.html`, P01 and P18).
The user, 11-29: "先建主键，但先不要删原来的…尽量根据向量的抽取逻辑来设计，不要搞那么多复杂的跨表。…后面再去处理向量进一步优化性能的部分".

## What it is

One D1 per environment (`people-master-staging`, `people-master`), three tables:

| table | key | holds |
|---|---|---|
| `person` | `pid` | one row per person: name, institution, ror_id, country, city, venue, role, event, student, job_seeking, n_papers, the handle if they have a confirmed bot, and which kinds of record they have (`kinds`) |
| `person_alias` | `(kind, value)` → `pid` | every id the person already has elsewhere: `author` (NeurIPS author id), `jobseeker`, `cv`, `invitee`, `attendee`, `handle`. This is the only place one store's id is joined to another's |
| `person_item` | `id` → `pid` | the people index's searchable items, one row per `dim` + `text` (+ quote, url, source, visibility). The id is the vector's id in Vectorize `people-items`, so a row and its vector are the same thing |

Shaped after the vector extraction (`context/person-items.js`, `network/people-index.js`): an item is what gets embedded
(`"${dim}: ${text}"`), so search needs only `person_item` (text and vectors) and then `person` for the card. No other join.

No e-mail, phone or contact value is stored here. They stay in the private tables (`instagent-neurips-private-rnd`,
`neurip-search-rd`), reached through the `invitee` / `jobseeker` alias.

## Only confirmed people bring their bot

The user, 11-30: "我们现在用户预制上下文，和主表的关系，必须得用户创建确认后才引入主表".

A bot's handle, its directory row and its items enter the master only once its person confirmed it. Confirmed means any of:

- the people index marks the handle active (`people_status.active`, set by `setActive` on a claim);
- a node lists the handle as `claimed`;
- the bot has its owner's chat (`ownerc:<handle>`).

Not confirmed: `built` (a bot prepared for someone by admin `/build`, unlisted until they confirm) and `simulated` (a
prebuilt account). Such a bot adds nothing. The public records it was built from (author, invitee, CV, attendee) stay as
their own person, with no handle and no items.

Live, `mirrorPerson` reads `people_status` first. An inactive handle is taken out: its items, its alias, the handle on
the person row, and the person row when nothing else names it. `setActive` calls the mirror on every status change, so
a claim brings the person in and a removal takes them out.

## How people are merged

Only links already decided elsewhere are followed:

- the invitee table's merges (`invitee.author_ids`, `jobseeker_id`, `cv_id`, `handle`; built by `invitee_build.mjs` with the user's 11-29 overrides);
- the portal's `jobseeker.author_id` / `cv_id` and `cv.jobseeker_id` / `author_id` (the CV map);
- the old attendee id `att:<sha1(e-mail)[:12]>` = the portal id (same hash);
- a bot's graph id (`gpid:<handle>`), `person_draft.src` (`agents/<h>.json`, `cv:<h>`, `relay:<h>`);
- a confirmed bot's own handle: `<name>-a<author id>` or `<name>-t<last 8 of the attendee id>` (`cv_prebuild.py`).

Never merged: same-name author records (`possible_same`, reported with their pids), and two different handles (each keeps
its own person; the link is listed in `report.json` for a human).

A pid, once given, stays with its records on every rebuild. A new person's pid is `p` + 15 hex of
sha256(`person|<strongest anchor>`), anchors in the order author, jobseeker, cv, invitee, attendee, handle.

## Running it

```
node relink-relay/pool/person_master.mjs fetch  --env staging   # read the current tables and who confirmed (nothing is written there)
node relink-relay/pool/person_master.mjs build  --env staging   # → pool/person_master/staging/out/*.json + report.json (not in git)
node relink-relay/pool/person_master.mjs schema --env staging   # CREATE … IF NOT EXISTS in people-master-staging
node relink-relay/pool/person_master.mjs load   --env staging   # upserts; --dry to count statements
node relink-relay/pool/person_master.mjs prune  --env staging   # take out handles no longer confirmed; --dry to count
```

`--env prod` does the same against `people-master`.

Staging, first build (11-29), before the confirmation rule: 41,706 people, 82,411 aliases, 29,511 items, 5,250 handles.
11-30, with the rule: 443 handles confirmed, 4,825 unconfirmed handles pruned; 430 handles and 449 items remain.

Production, first build (11-30): 41,509 people, 77,361 aliases; 214 confirmed handles, 200 of them in the directory;
688 unconfirmed handles left out; no items yet (the production people index has none).

## Not done yet (in order)

1. Services still read their own tables. Next: find reads `person_item` + Vectorize only (review P03), retiring the in-memory directory scan.
2. Channel contacts (`ownerc:` / `agentof:` / IdentityRegistry bindings) as `contact` aliases, E.164 only (P18).
3. Per-person memory in the person DO keyed by pid (P02).
4. Vector performance and the qwen3 re-embedding of papers / sessions / CVs (P16), after the above.
