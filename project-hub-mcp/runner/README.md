# Claude runner (coding tasks delegated through the hub)

`claude-runner.mjs` takes one waiting task from `hub.and.bot/a2a/runner/next`, works on it in a fresh worktree with a
headless Claude Code that can only read and edit files there, pushes `q/claude-<id>`, and reports to the hub. See the
header of the script and `../a2a.js` for the rules.

Nothing here installs itself. To turn it on (each step is the owner's decision):

1. Hub secrets, never pasted into a chat: `A2A_KEY` (new random value; goes into AgentForce as the Bearer token),
   `A2A_RUNNER_KEY` (new random value; also saved, mode 600, in `~/.config/instagent/a2a_runner_key`, on this Mac only)
   and `A2A_OWNER_ID` (the owner's own DingTalk user id: the only sender whose tasks are taken). Then `./deploy.sh`.
   Without all of `A2A_KEY` and `A2A_OWNER_ID` the hub takes no task at all.
2. First run by hand against a throwaway repository, with a harmless task: `RUNNER_REMOTE=<url of a scratch repo> node project-hub-mcp/runner/claude-runner.mjs`
   (it does nothing when no task waits). Only then without `RUNNER_REMOTE`, on the real one.
3. Background: a launchd job that runs the same command every minute. It keeps its clone and worktrees under
   `~/Library/Application Support/instagent-runner/` (launchd cannot read Desktop).

To stop it: unload the launchd job; tasks then stay "submitted" in the hub and can be canceled (`tasks/cancel`).

Whose tasks, which machine, how to stop:

- Only a call that names the owner's own account as sender is taken; every other is refused and listed under
  `refused` in the `claude_tasks` tool. The hub has that id on the caller's word, so the runner also asks on this Mac's
  screen before each task ("不做" is the default; no answer in two minutes is no). There is no setting to turn the question off.
- The hub hands tasks to one machine: the first that asks with the runner key. To move to another Mac, delete the KV
  key `a2a:machine`.
- `node claude-runner.mjs off` closes the door at the hub (nothing taken in, nothing handed out); `on` reopens it.
- What ran is in `~/Library/Application Support/instagent-runner/tasks.jsonl` and, for 30 days, in the hub.
