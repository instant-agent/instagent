# Design

## Source of truth
Active · 2026-10-31. Scope: the current Web surface: `/`, `/join/`, `/join/review`, `/bind/`, plus generated `/d/:id` and `/md/:id` answer pages. Evidence: current HTML, app/state modules, frontend tests, and Beautiful UI's official gallery, README and foundation stylesheet at https://www.beautifului.dev/ and https://github.com/slev12397/beautiful-ui. This is a native CSS adaptation of the visual language, not a React component installation or pixel copy of the gallery. Chat, Streaming Text, Prompt Bar and Approval Card patterns are adapted to the existing native DOM.

## Brand
Use and.bot's personal, approachable language. The join surface omits the brand header and English eyebrow following the user's browser comments. Convey care through legible controls and honest status. Avoid gradients, heavy glass, oversized pills and decorative dashboards.

## Product goals
Make adding personal materials and confirming identity easy to scan. Preserve every current business rule, recovery action and asynchronous protection. Success: existing tests pass, all real states remain actionable, desktop and mobile have no clipped controls.

## Personas and jobs
People building a personal bot, often using a phone. Add text, files/folders or links; understand processing; resolve errors; confirm ownership; see the completed bot.

## Information architecture
One `/join/` route, with presentation order driven by the existing backend `phase`. Until completion: brand/explanation, optional name, three material inputs, material card, current identity/build state, privacy/delete and next action. For `completed` and `completed_with_warnings`: result heading, the bot result (including warnings), then a closed "Your submitted information" details card containing the name, three inputs and material list. Keep a visible, keyboard-operable expand entry. DOM reading/focus order follows the visual order; move existing nodes without recreating controls or their event handlers. User expansion survives polling and resets to the appropriate default on a new draft or completion transition. No new backend completion field. Material methods are alternatives; no invented completion steps. Processing messages remain floating and recovery actions remain available in unfinished/failed phases.

## Design principles
The independent `/join/review` surface follows the same native Beautiful UI tokens and card hierarchy. The homepage has a visible profile-review link with validated event context. A bare review URL resolves the existing bound browser identity through an authenticated server endpoint, or validates the retained local draft credential; it never creates a draft or trusts a browser-supplied bot handle. No available identity shows entry/binding actions, not a broken-link page. Existing review links keep their credential in the fragment. Review loading, introduction generation, goal changes and final submission use bounded requests, one write at a time, preserved input, actionable failures and stale-response protection. Save/delete/category controls are disabled during a write. Returning from browser history or losing identity must not display stale owner content. Keep the source quotes and goal conditions. Saved privacy, reach and notification preferences are explicitly described as pending runtime support; the UI must not promise they are enforced. The success state includes a clear homepage action.

The chat homepage links to bot/materials, profile review and binding. Bound browsers load their existing bot from authenticated server state before showing collection controls. Keep unrelated local draft credentials unchanged. Completed results and material disclosures retain the current layout; restored material is read-only and loaded lazily when expanded. Missing data or uncertain identity shows actionable feedback and blocks creation. Revoked credentials clear the previous owner's displayed material. The binding page keeps code preview and explicit confirmation separate. Answer-page browser chrome shares the same tokens; fixed-size exported cards remain unchanged.

Quiet surfaces, explicit hierarchy, real state before animation. Keep data flow and control bindings; change DOM order only for the phase-driven result priority. Disclose lengthy format/site help using native details without hiding errors or live status.

## Visual language
Cool near-white canvas, white surfaces, solid hairline borders and subtle layered shadows. Dark theme uses blue-gray surfaces. One blue accent, green/orange/red for semantic states. Local system sans stack, tabular numbers and monospace codes; no external font requests. Radii: chips 6px, controls 8px, cards 10px, floating surfaces 14px. Spacing follows a 4px base. Motion limited to active spinners and short control transitions.

## Components
Keep native inputs, buttons, upload picker/drop target, disclosure help, material/context rows, status badges, confirmation panel and build steps. All presentation tokens live in the join HTML stylesheet. Maintain existing IDs and generated class names, including `[hidden]`, `.is-busy`, `.st.*`, `.upload-row` and `.step.*`. No Beautiful UI demo timers.

## Accessibility
Target WCAG 2.2 AA for the changed surface; verify keyboard focus, readable muted text and 44px primary touch controls. Preserve live regions, disabled/busy semantics and file input attributes. Label textareas. Honor reduced motion. Never use color as the only task-state indicator.

## Responsive behavior
Centered main container up to 1200px. Three equal material columns from 1024px; two columns at tablet widths, with links spanning the second row. One column on phones. Long names and URLs wrap. Item actions wrap below their content on narrow screens. Bottom action respects safe areas; content has enough bottom padding to remain reachable.

## Interaction states
After a new build completes and its browser identity is verified, navigate once to `/` with the validated event code preserved. A successful binding confirmation, draft-identity restore, or newly bound waiting browser likewise returns home. Show processing/success/returning feedback and keep writes locked during navigation; failures stay actionable without a false success redirect. Existing completed `/join/` views and already-bound `/bind/` management visits remain available. The homepage reads fresh server identity after navigation and also refreshes when restored from the browser history cache, hiding new-user guidance after completion.

On `/`, read the current session without creating one. Show the two information-entry and existing-bot binding actions only after confirming the browser has neither a bound bot nor entered local-draft information. Bound/completed users retain the chat layout. While checking or after failure, show a compact status/retry without misclassifying the user as new. Keep chat usable, preserve event context on the entry link, serialize checks and discard stale results after a refresh or navigation.

Keep all existing loading, empty, error, success, disabled, offline, uncertain, queued, parallel upload, serial reading, waiting, cancelled and recovery states. Source every task state from the existing app/backend. Completed builds continue to hide Next and identity confirmation.

Request failures use visible, localized, actionable copy on chat, information entry, review, home identity checks and binding. Show a valid server-provided request ID when available; never invent one or render raw server messages, stack traces, credentials or HTML. Preserve typed input and partial replies. Recovery is explicit: retry safe reads, reconcile uncertain writes, or restore a chat question for editing without automatically sending it. Cancellation on navigation is quiet; late responses and animations cannot overwrite a newer view. Error references wrap on narrow screens and clear after recovery.

Task messages remain visible while processing/waiting or failed; successful completion dismisses after 5 seconds. Closing a message suppresses the same state across polling, while a new state can show an updated message. Existing inline failure/recovery controls remain available. Completion shows linked social-profile icons with a lower-right check only for successfully imported own-profile links included in the build; this means source association, not OAuth or verified account ownership.

## Content voice
Keep existing Chinese/English application copy and terminology. New static labels have both locales selected by document language. Keep local-fixture explanations visibly separate from production content.

For completed/warning states, greet the user as "HI，{username}" using the created bot handle, then saved handle/name as fallbacks. The description prompts connecting an IM app for retrieval and asking the bot questions. Keep event context in the hero when an event code is present, without reintroducing the removed header. The main-branch identity integration adds an explicit /bind/ entry and separate live status. Preserve the upstream binding-code preview/confirmation UI on that route. Restore a completed draft's browser identity once, with timeout/error feedback; never repeat a consumed proof during polling or reload. Identity errors must not alter the completed bot/material state.

## Implementation constraints
No new runtime dependencies. Preserve request/polling/retry/concurrency protections. The 2026-10-31 PC follow-up explicitly makes names optional: before confirmation, an unnamed draft uses the existing model binding to extract a name supported by read material, otherwise the chosen handle is the display-name fallback. Explicit names take priority, and stale inference must not overwrite new input. Preserve current DOM bindings. Run the full test suite with local integration enabled, syntax/diff checks, and browser verification of desktop/mobile and completion. Save a screenshot and leave the local page open.

## Open questions
None blocking. The user approved Beautiful UI style adaptation and retaining existing behavior; external service production acceptance remains outside this visual change.
