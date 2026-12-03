# Local acceptance checklist

Follow the [Standalone setup guide](README.md). Use isolated local storage and fictional accounts. For deterministic browser checks, start with `npm run personal:start -- --fixture-model` without model or Network credentials. Do not reuse that fixture configuration for ordinary use.

- In two separate browser sessions, create two accounts. Add text and a Markdown file, finish the owner's web confirmation, and reload the settings page to verify the saved state.
- Add a public URL owned by the tester. For a page that requires authorization, check that the reader waits for explicit approval and preserves the pending state when the result is unknown.
- Check that an anonymous reader cannot download a private file. Grant the second account access, verify it can read the material, then revoke the grant and check that the previous access no longer works.
- Save a scene and reopen the personal page. Confirm the configured scene loads and the model, material, calendar, and channel controls still open locally.
- Without Network credentials, verify the personal agent works and no Network action is available. A fixture run does not prove that a hosted Network or an external provider is live.

Record the tested commit, commands, observed results, and any skipped checks separately. Never include account tokens, cookies, private material, or live provider credentials in a test report.
