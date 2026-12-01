# Fireside

A fireside-style conversation that ends with the one who invited her becoming her agent. It is not hosted: the voice is someone in the Likewise network who invited her, with a host's curiosity but talking as a peer, and it never calls itself a host. The host reads what the person has already made public, asks what she wants an agent for, then works out what it still needs to know in order to speak for her when others ask. It replaces the form-style onboarding.

Run it: `node research/fireside/server.mjs`, then open http://localhost:8790. Defaults: Jev on, Sonnet 5.5 with minimal reasoning. Jev and the rules decide; the host model only writes.

Settings (environment):
- `FIRESIDE_MODEL`: default `anthropic/claude-sonnet-5.5`.
- `FIRESIDE_REASONING`: default `minimal`; or `low | medium | high | xhigh`, or `default` for the model's own adaptive reasoning (deep, slow after a few turns).
- `FIRESIDE_JEV=off`: skip Jev; the rules still run with every fact unknown (also `jev: false` per request).
- `FIRESIDE_MAX_TOKENS`: default 100000. Length is set by the prompt, not by this ceiling (reasoning comes out of it).
- `FIRESIDE_CLEAN_MODEL`, `FIRESIDE_EXTRACT_MODEL`: default `deepseek/deepseek-v4.1-flash`.

Model calls go through the `fireside-llm` Worker (`worker/`, live at https://fireside-llm.luckily-app.workers.dev since 2026-10-17):
- It is a separate deployment that does not change any existing Worker. It calls bio-proxy's `LLM` entrypoint through a service binding, so the OpenRouter key stays in bio-proxy.
- Access requires the header `x-fireside-key`. The key lives in the Worker secret `FIRESIDE_KEY` and locally in `~/.config/relink/fireside_key`, and is never committed.
- `POST /stream` pipes `LLM.chatStream` (text as generated, ending with NUL + `END:<finish reason>`); `POST /chat` returns the whole reply; `POST /decide` calls Jev (`LLM.decide`).
- `reasoning` is passed through; bio-proxy accepts it since the 2026-10-17 patch (`bio/worker/live-2026-10-17-no-reasoning/`). `reasoning: "none"` is rejected by OpenRouter for Sonnet 5.5 (400).
- Models allowed: Claude models, plus DeepSeek V4.1 Flash for the cheap clean-up jobs.
- Redeploy with `cd worker && npx wrangler deploy`.

## Files

- `../aie-fireside.html`: the page. Taps first, voice always. It shows the host's words as they stream; the options open as soon as the question is written, while the ledger is still being filed. If she finishes before filing is done, her answer is held and sent the moment the turn lands. Spoken answers are cleaned before they are shown or sent.
- `server.mjs`: serves the page and streams each turn (`/api/turn`, `/api/close`), plus `/api/clean` for speech-to-text.
  - Each turn: Jev reads her latest answer for facts, `decide()` turns the facts into the turn (layer, kind, move, need), and the host writes it.
  - The host writes a line format, spoken fields first: `@need`, `@reflect`, mock lines (`@asker`, `@rq`, `@a_mine`, `@a_info`), `@ground`, `@question`, `@sparks_label`, then `@spark`, `@card` or `@topic` lines by kind, and last `@data` (items and coverage as JSON).
  - The page gets newline-delimited JSON events: `meta`, `jev`, `plan`, `delta`, `field`, `done`, `error`.
  - If `@data` is missing or unreadable, the spoken part is kept and nothing is filed for that turn.
- `worker/`: the `fireside-llm` Worker.
- `sophia.json`: one person: `modules` (her own public pages) and `needs` (what others will ask her agent; for each, what her pages already answer and what is missing).

## Three layers

The evening, and the side panel, have three layers. The panel highlights the layer she is in.

1. **Calibrate.**
   - **Purposes.** What she wants her agent for: 5–7 purposes drawn from her pages, each tied to the needs it opens. She taps any.
   - **Highlights.** Which highlights people should hear first: six cards from her pages, drawn three at a time.
   - **Depth.** How much to say about personal topics. Each topic gets a scale: leave it out / just mention it / tell the story / ask me first.
   - **Cases.** A few short questions on her professional cases, around the purposes she picked.

   Panel: "Lead with", "How much to say", and what was heard. Each heard item is filed under the page it extends, with its tier.
2. **Tune the tone.**
   - **Gate.** She chooses "Try answering for me" or "Searchable only". Searchable only means what she said becomes a profile people can look up, and the agent does not answer for her.
   - **Mock.** If she tries it, a realistic person asks a question. Two answers appear side by side: A in her way, B as plain points. She taps A / B / mix / neither and can say what to change.
   - **Retry.** A correction or "neither" gets a rebuilt try, at most three.

   Panel: the answer-for-me / searchable-only switch, her verdict on each try, and "When people ask me about you".
3. **Interest & intent.**
   - **Reach-out.** When the agent should reach out to people for her. The options are triggers drawn from her purposes, plus "Just tell me, I'll decide" and "Don't reach out for me".
   - Then the handover.

   Panel: her purposes, what she said she wants, the reach-out triggers, and tools (calendar, email, LinkedIn) to connect later. Connecting tools is what lets the agent reach out, not only answer.

Every question has something to tap, and the mic is always open to add more. The host's lines are short:
- The reflect is at most 12 words. It is empty when she only tapped, and it never repeats her taps back.
- The question is at most 15 words, addressed to her as "you".

The handover shows:
- How the agent introduces her or, if she chose searchable only, what people will find.
- What it still can't answer.
- The ways of saying things she may let it use.
- Her intents and reach-out triggers.
- The limits she must confirm before anything goes live.

## Who decides what: Jev, rules, host

- **Jev** (`typesafe/jev-1.13`, ~0.4 s) answers factual questions about her latest answer, reading the last three rounds:
  - **rich**: a case, story, number or vivid phrase that one more question could open.
  - **limit**: a refusal. Preferences and conditions are not limits.
  - **intent**: her own want, not what she needs from others.
  - **sensitive**: she raised family, money, health, job loss or a relationship.
  - **stop**: she wants to stop.
  - **correction** (only after a mock): she corrected the sample answer.

  Each comes back as a probability: ≥0.65 counts as true, ≤0.35 as false, anything between as unsure.
- **Rules in code** (`decide()` in server.mjs) turn the facts into the turn: layer, kind (purpose, cards, choice, depth, gate, mock, reach, wrap), move and need.
  - rich → one level deeper, once.
  - limit → move on and leave it for her to confirm at the end.
  - sensitive → a depth question.
  - stop → offer the handover.
  - correction or "neither" → rebuild the mock.
  - Needs come from her purposes, biggest gap first. When Jev is unsure whether to go deeper, the host decides.
- **The host** (Sonnet 5.5, minimal reasoning) writes the turn it is given and files what she said.

What we learned designing Jev's input (2026-10-17, on 7 invented answers):
- Strategy questions came back flat. "What should the host do" and "which need will she open up about" gave 0.24–0.32 across nine needs. Factual questions about the text came back sharp.
- The last three rounds were the best window.
- Errors came from loose criteria, so the criteria are written precisely.

## How she says things

Style is judged over everything she said and her own published words, never per answer. Labels alone ("direct", "witty") don't help a model write, so the output is material:
- A cheap model (DeepSeek V4.1 Flash) proposes recurring phrases and sentence patterns, each with a verbatim example. Code keeps only examples that really occur in her words. From her pages, only words in quotation marks count as hers.
- Jev keeps what is characteristic of her (not stock phrasing). It also judges whether each would work when her agent says it: clear, warm or fun, rather than private or mimicry. Her own story phrases ("almost there", "unlearning") come out as hers but not for the agent to use.
- At the handover she marks each: "Use it for me", "That's me, keep it mine", or "Not me". The agent uses her style because she finds it works, not to imitate her.

Speech-to-text is cleaned first by the same cheap model:
- It removes fillers, stutters and false starts, adds punctuation, and keeps her wording.
- If the result is much shorter or longer than what she said, it is discarded and her words are kept as said.
- Without cleaning, Jev read spoken answers as less direct and less brief than the same words written.

## Principles

- **About the person, not an event.** Intents she gives are taken seriously and weighted.
- **Open like a late-night host.** The first line is written by the model for her: one or two sentences that make her feel known (a specific, true read on her work, warm, a little wit). It never says what was read, lists her pages or credentials, or explains the process; the purpose question follows from it.
- **Few words, high value.** The host is brief and leaves the room to her; she can stop at any time.
- **Taps first, voice always.** Options, cards and scales carry most turns. Options are multi-select, except the gate, the mock verdict and the handover offer.
- **Every answer maps back to its source**: the module it extends, the need it answers, and a kind (craft, taste, belief, story, feeling, interest, intent, limit, fact).
- **Limits are careful.** They are marked to confirm. Going live stays blocked until she has confirmed, edited or dropped each one.
- **Three tiers decide what her agent may say**:
  - Bring it up: anyone.
  - Only for people likewise: people who lived the same thing, after they share theirs.
  - Only for people close to her: never volunteered.

  Family, money, health, job loss and relationships default to likewise or close, even when posted publicly.
- **Sources are only her own public pages and the conversation**, never other people's posts about her.

## Reasoning and quality (2026-10-17)

The test used the same 7-turn conversation, cut after answers 1, 3, 5 and 7. Each setting ran 2–3 times and was judged blind by Opus 5.5 (published comparison: https://claude.ai/artifact/GcyMSaMguW2R4gFPjXyADo).
- With no reasoning setting, Sonnet 5.5 reasons deeply once the conversation grows: 8–12 s before the first words from turn 3. That was the earlier silence.
- Scores and time to first words:

  | Setting | Score /10 | First words |
  |---|---|---|
  | xhigh | 6.94 | 10–20 s |
  | Jev + xhigh | 6.83 | |
  | Jev + medium | 6.67 | about 2 s |
  | medium alone | 6.31 | |

  Two judgings of the same answer differ by 0.58 on average.
- Jev added to medium supplied the judgment medium lacked, such as re-rehearsing after "too polished". Added to xhigh, it changed neither score nor speed.
- Problems common to every setting, which the prompt now addresses:
  - Reflections running to two sentences.
  - Catch-all sparks ("Depends on…").
  - Family stories filed as anyone.
  - Inferred items she never said.

Since 2026-10-18 the default is Jev + minimal, with judgment moved into Jev's facts and the rules. The host only writes. An end-to-end run through all three layers took about 1.5–2 s to first words and 3–5 s per turn (Jev ~0.4 s); the handover took about 6.5 s. This setting has not been blind-judged yet.

## Deferred: the network module

The module that assumes a network of other people at an event is left out for now and will be designed separately later. It covers suggested introductions, matching against attendees and speakers, and event-specific intents.

## Known gaps

- Jev + minimal under the three layers has not been blind-judged against the 2026-10-17 results.
- Mock version A sometimes runs past 40 words, and reflects past 12.
- Tools (calendar, email, LinkedIn) are placeholders; the agent can't reach out yet.
- The host's lines are not spoken yet; with streaming, TTS can start on the first finished sentence.
- Nothing is persisted. Reloading the page starts over; her picks (highlights, depth, mock verdicts, expressions, limits) are not saved.
- Only one person (`sophia.json`) is set up. Needs (and the opening purposes) should eventually be generated per person from their modules.
