## Context

The factory has no outbound path in local mode. A stop that needs a person is written to the event log and printed by the command that hit it. Nothing reaches a person who is not watching. Approvals expire at most 24 hours after issuance, and nothing reads the time left.

The pieces this change needs already exist.

- `recordStop` appends one `blocked.recorded` event per new stop with the invariant code, actor, and level, and returns early for an identical open stop. That is the "recorded once" trigger.
- A blocked-state report holds the filled command of each option, including `record-approval` for `approval-missing`. The open per-item records under `.factory/blocked/` are derived data that no gate reads, and `resolveClearedRecords` already evaluates live state to mark a record resolved.
- Approval files hold `issuance` and `expiry`, and `risk-gates.mjs` already reads them to authorize.
- `.factory/config.json` holds optional integration settings, and `doctor` validates them without requiring them.
- `.factory/checks.json` and the principal verifier already name argv arrays that the factory runs without a shell.

## Goals / Non-Goals

**Goals:**
- A person learns within minutes that a human-level stop is waiting, with the command that resolves it.
- A person is reminded once before an approval lapses.
- `approvals pending` shows the same list on demand.
- No hook configured means no change in behavior.

**Non-Goals:**
- Trackers, chat questions, a watchdog or daemon, retries or queues, and anything a hook can use to approve (see the proposal's out of scope list).

## Decisions

### Pending means two things

The issue says "waiting approvals and decisions with age and expiry". An approval that has not been issued has no expiry, and an issued approval has no age worth reporting, so one list cannot carry both columns. The listing has two groups.

- Waiting: open stops with level `human`, with age since `recordedAt`. `approval-missing` is a waiting approval, and every other human-level stop is a waiting decision.
- Expiring: issued approvals that are unrevoked, unexpired, and bound to a work item that is not done, with time left.

A stop counts as waiting only when live state still shows it unresolved. The command reuses the evaluation that `resolveClearedRecords` uses, without writing the result, so a stale record never shows as waiting. This keeps the rule that a derived record is not read as a gate.

Alternative considered: one list of only the waiting stops. It misses the pre-expiry reminder, which the issue asks for.

### The stop hook runs inside `recordStop`

`recordStop` is where a new stop is written and where repeats are dropped, so the hook fires once per stop with no new state. The dispatch runs after the event is appended, only when the new event's level is `human`, and it never throws into the caller.

Alternative considered: a separate scan that finds new stops later. It needs its own "already notified" state and delays the message.

Cost: the hook runs in the command that hit the stop, so the command waits up to `timeoutSeconds` per hook. The default is 5 seconds, and the cap is 60. Detaching the hook would remove the wait, but a detached child outlives the CLI, cannot be tested deterministically, and has no portable "wait for it" on Windows. The wait is bounded and documented instead.

### The reminder is a command, not a daemon

The factory runs no background process, and #87 (a watchdog) is a separate issue. `approvals pending --notify` does the reminder check and the sends. A person schedules it with cron, a systemd timer, launchd, or Task Scheduler. Once-only is read from the event log: a reminder is sent only when no `notification.sent` or `notification.failed` event with trigger `reminder` exists for that approval id and hook id. A failed send is not retried, so a broken hook does not repeat every minute.

Alternative considered: also check on every `run` and `next`. It adds an unrequested side effect to commands that are otherwise read and write only their own state, and it gives no reminder to a person whose agent is idle, which is exactly when the approval is about to lapse.

### Hook kinds

Two kinds cover the issue's recipes and add no dependency.

- `command`: an argv array, run without a shell, with the payload as JSON on standard input and placeholders replaced inside one argv element. A placeholder never splits an element, so a value with spaces or quotes cannot add arguments. The command runs in the project root. Output is discarded and never stored.
- `webhook`: a JSON POST to the URL in the environment variable named by `urlEnv`. The factory reads the variable when it sends and never writes the URL anywhere, including events and doctor output. Teams and chat webhook URLs are secrets, so a URL in a committed file would leak one. https is required, except `http` to a loopback host so tests and a local relay work. Redirects are not followed.

### Where hooks live

Hooks are defined in `.factory/config.json`, which is committed. A command hook therefore runs project-configured argv on the machine of whoever runs `idefactory`. That is the trust model of `.factory/checks.json`, whose argv `verify run` executes, and of the verified-principal verifier, so a change to either file already gets the same review. The proposal names the cost, and the doctor output and help say so.

Alternative considered: a per-machine file in the local run-state store. It would keep a command off a teammate's machine, but each person would configure notifications by hand, the local store exists only inside a git worktree, and the issue asks for a project setting.

### Payload

The payload is built from the stop's report and the approval record by a fixed list of fields: `schemaVersion`, `event`, `time`, `change`, `task`, `attemptId`, `invariant`, `actor`, `level`, `command`, and for a reminder `approvalId`, `action`, `expiry`, and `minutesLeft`. The `message` of a report can hold free text, so it is left out. The `command` text is the filled option command, which holds ids and flag names only.

### Standing authorizations

A standing authorization is listed, because a person may want to renew it, but it is not reminded about. It has no work item, so "still needed" cannot be decided, and its lifetime can be 168 hours. This is a default that is cheap to widen later.

## Risks / Trade-offs

- A committed `notify` setting runs a command on teammates' machines. Mitigation: argv only, no shell, `doctor` validation, and the README states it.
- A hook fires from inside the command that hit the stop and can delay it by `timeoutSeconds` per hook. Mitigation: a short default and a cap.
- Delivery is best effort. A person who needs certainty uses `approvals pending`. The failure code is in the event log.
- Reminders depend on a scheduler that the person sets up. Mitigation: the recipe gives the exact command, and `approvals pending` without `--notify` stays safe to run by hand.
- A webhook payload names changes and tasks. Mitigation: the person chooses the endpoint, and the payload holds ids only.
- HALT does not stop a notification. A notification changes no state and tells people about the stop, so it runs under HALT.

## Open Questions

For Jason's review, each with the default this proposal uses.

1. Is "pending" the two groups above (waiting stops, and issued approvals with time left)? Default: yes.
2. Are hooks in committed `.factory/config.json` acceptable, given that a command hook runs on every teammate's machine? Default: yes, as with `.factory/checks.json`.
3. Is a scheduled `approvals pending --notify` an acceptable reminder trigger, with no daemon? Default: yes.
4. Should standing authorizations be reminded? Default: no.
5. Is waiting up to `timeoutSeconds` per hook inside the stopping command acceptable? Default: yes, 5 seconds.
