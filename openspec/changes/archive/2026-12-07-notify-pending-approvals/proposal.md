## Why

Part of #73 (epic #65, build order 14 of 42). In local mode nothing tells a person that a step is waiting for them. Only cloud mode moves the Azure DevOps story to Waiting on Human (`src/lib/board.mjs`). A scoped approval also expires at most 24 hours after it is issued, so an approval can lapse before the work that needs it runs. In the private consumer repo `trader`, 5 approvals and 7 human-actor blocked stops were recorded, and the review found no sign of a notification path. A person who is not watching the terminal finds out late, or never.

Reading the code shows what already exists and what does not.

- Every stop is already recorded. `recordStop` appends one `blocked.recorded` event with the invariant code, the actor, and the level, and it skips a repeat of the same stop. A blocked-state report names the command that resolves the stop, such as the `record-approval` option of `approval-missing`. This is a ready trigger for "a human-level blocked state is recorded", and it already fires once per stop.
- An approval record carries `issuance` and `expiry`, and `risk-gates.mjs` refuses a lifetime over 24 hours (168 hours for a standing authorization). Nothing reads the remaining time before the approval is needed.
- There is no command that lists what is waiting. A person has to read `run` output or the `.factory/blocked/` records.
- Configuration for optional integrations lives in `.factory/config.json` (`forge`, `board`), and `doctor` already validates it. Check argv from `.factory/checks.json` is already run by the factory without a shell, so running a configured argv from committed project configuration is an existing trust model.

## What Changes

- New read-only command `idefactory approvals pending [--json]`. It lists what is waiting on a person, in two groups.
  - Waiting: each open blocked stop whose level is `human` and that live state still shows unresolved, with the change, task, invariant code, the command that resolves it, when it was recorded, and its age. An `approval-missing` stop is a waiting approval. Every other human-level stop, such as a `resume` or a capped lockout, is a waiting decision.
  - Expiring: each issued approval that is not revoked, not expired, and bound to a work item that is not done, with its action, approver, issuance, expiry, and the time left. A standing authorization is listed too.
  - It writes no file and no event, and exits zero when nothing is waiting.
- New optional `notify` settings in `.factory/config.json`: a list of hooks (at most 8), each with an id, a kind, and an optional `on` list of `blocked` and `reminder`; `reminderWindowMinutes` (default 120, range 5 to 1440); and `timeoutSeconds` (default 5, range 1 to 60).
  - A `command` hook is an argv array run without a shell. Placeholders `{change}`, `{task}`, `{invariant}`, `{command}`, and `{event}` are replaced inside one argv element, and the payload also arrives as JSON on standard input.
  - A `webhook` hook posts the payload as JSON to an https URL that it reads from a named environment variable (`urlEnv`). The URL is never stored in the project, because a Teams or chat webhook URL is a secret. A plain `http` URL is accepted only for a loopback host.
- When a human-level stop is recorded, each hook that listens for `blocked` runs once with the work item, the invariant code, and the resolving command. A repeat of the same stop does not run it again, because the recording is already deduplicated.
- `idefactory approvals pending --notify` also sends one reminder, per hook that listens for `reminder`, for each approval that is within `reminderWindowMinutes` of its expiry and bound to a work item that is not done. It sends it once per approval and hook. A person schedules this command (cron, a systemd timer, a launchd job, or Task Scheduler), because the factory runs no background process.
- The payload carries codes and ids only: the event name, time, change and task ids, attempt id, invariant code, actor, level, the resolving command text, and for a reminder the approval id, action, expiry, and minutes left. It carries no note, finding, path, message, or evidence.
- A hook never changes state. A failure, a timeout, or a missing URL variable is recorded as one `notification.failed` event with a code and does not change the exit code, the stop, the run, or any gate. A send is recorded as one `notification.sent` event with the hook id, the trigger, and the same ids. With no `notify` setting, nothing is read, run, or written beyond today.
- `doctor` validates the `notify` settings when they exist and does not require them.
- The README and the governance guidance document recipes for a desktop notification (macOS, Linux, Windows) and for a Teams webhook, with the scheduled reminder command.

## Outcome and cost

Outcome: a person who is not watching the terminal learns within the hook's delay that a human-level stop is waiting, with the command that resolves it, and is reminded once before an approval lapses. Success is that the `approval-missing` and other human stops that `idefactory autonomy report` counts (7 human-actor stops and 5 approvals in `trader`) reach a person without them polling `run`, and that `approvals pending` shows the same list on demand.

This change adds no gate, check, or lockout. It adds one read-only listing command, an opt-in hook that can only inform, and two event types.

Cost: a hook adds up to `timeoutSeconds` to the command that records a stop, for each configured hook, because the stop is recorded and the hook runs before the command returns. A configured command hook runs project-configured argv on the machine of whoever runs `idefactory`, exactly as `.factory/checks.json` already does, so a reviewer of a change to `.factory/config.json` must read `notify`. A webhook sends codes and ids to a third party that the person chose, and a leaked payload exposes change and task names. The reminder needs a scheduler that the person sets up. Every send or failure is one more event line.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

The issue lists `human-governance` and `authority-levels`. Reading `openspec/specs` shows the behavior lives in two more places, so this change touches these:

- `human-governance`: the pending listing, the hooks and their configuration, the once-only trigger and reminder, the payload content, the no-config guarantee, and the doctor check.
- `authority-levels`: a notification has no authority. A hook cannot approve or resolve anything, `human` for a notification follows the effective level of the gate, including a gate a project raised, and no gate is added.
- `factory-event-log`: the `notification.sent` and `notification.failed` events, with codes and ids only.
- `cli-help`: targeted help for `approvals pending` and the `notify` settings, with the global usage text unchanged.

## Impact

- New `src/lib/approvals-pending.mjs` (the listing) and `src/lib/notify.mjs` (config reading and validation, payload building, hook dispatch, once-only checks). Small edits in `src/lib/blocked-states.mjs` (`recordStop` calls the dispatch after the event is appended), `src/lib/run.mjs` (the `approvals` command), `src/lib/event-log.mjs` (the allowlist), `src/lib/govern.mjs` (doctor), and `src/lib/command-help.mjs`.
- `README.md` and `templates/skills/factory-governance/SKILL.md`, plus the generated adapter copies, for the recipes and the command.
- `test/` additions. Tests use a command hook that writes a file and a loopback HTTP server, so no test needs the network or a model. The frozen global help text does not change.
- No new dependency. `.factory/config.json` gains an optional `notify` object, and a project without it is untouched.

Out of scope:

- Posting to a tracker, or asking a structured question in chat. That is `post-structured-escalation-question` (#97).
- A watchdog or daemon that scans for stalled sessions (#87) and any background process. The reminder is a command that a scheduler runs.
- Making a notification a gate, an approval, or a condition of `run`, `complete`, or any transition. Delivery is best effort and never blocks work.
- Retrying a failed send, queuing, or delivery receipts. Each hook runs once per trigger.
- Reading replies, or approving from a notification. Approval stays `idefactory approve`.
- Cloud mode and the Azure DevOps board, which already move the story to Waiting on Human.
- Hook kinds beyond `command` and `webhook`, such as email or a vendor SDK, and any new dependency.
- Notifying about agent-level or independent-level stops, or about a run budget stop that is not human-level.
- Issues #74 and later.
