---
name: factory-governance
description: >
  Enforce factory approvals, halt, and reviewer lockout. Use when work needs
  spend, publishing, deployment, a human decision, or a rejected review.
---

# Factory governance

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help approve` and `idefactory help lockout` list what those commands take. Add `--json` for structured output. Do not read the CLI source to learn usage.

## Pull requests

The only legal pull-request steps are `idefactory pr open <change>`, `idefactory pr comment <attemptId>`, and `idefactory pr capture <change>`.
The agent never merges. It does not open or edit a pull request through the Grok Build pull-request tool or a hand-written `gh pr create` or `gh pr edit`.

## Routine steps and external effects

When the human asks you to run, or to run the full pipeline, for a change, that request covers `sync-tasks`, `run`, `verify`, and `complete` for that change, with the attempt, red, and method records they involve. Do not ask again before each of them. The cover ends when the run stops and does not extend to another change.

These still wait for a separate human request: `approve` (the human's own record; never run it for yourself), `ci scaffold`, archive, and spec sync. Pass `--new-run` only after a budget stop or `retry-cap`, and only while the change is under `run.maxNewRuns`. `vacuous-red` clears on the next run, and `unchanged-state` clears once its condition is resolved, so run again without `--new-run`.

The cover does not waive a true profile human gate, an active lockout, `HALT`, a run budget stop, or independent review.

Before any action with an external effect (publish, deploy, spend, creating an account), run `idefactory authorize` and proceed only when it reports `authorized: true`. When it reports `authorized: false`, stop and report the reason and the `approve` command. When it reports `authorized: true`, do not ask whether to proceed.

## Blocked states and authority

Read the report with `--json` before you act on it. Take the first option that is `supported`, has `resolves: true`, and has an authority of `agent` or `independent`:
- `agent`: run it yourself.
- `independent`: run it only under an identity other than the implementer's, such as the reviewing role. Never run it as the implementer.
- `human`: a person decides. Stop and quote the report to them. Do not ask for a decision that the packet lists under standing decisions.

A person is needed only for these gates, which the authority table marks `human`:
- `record-approval`: approve a publish, deploy, spend, or account action, or a human gate on a task. Command: `idefactory approve <id> --note "<why>" --change <change> --task <task> --action <action> --approver <id> --expiry <iso>`
- `triage-approve`: approve or close a triaged defect before implementation. Command: `idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>"`
- `triage-reject`: reject a triage packet and request reinvestigation.
- `scrap-change`: scrap an OpenSpec change and remove its factory metadata.
- `clear-scrapped-branch`: delete or rename a retained factory/<change> git branch after scrap. Command: `git branch -D factory/<change> (or git branch -m factory/<change> <new-name>)`
- `resume`: remove HALT. Command: `idefactory resume`
- `raise-new-run-cap`: raise a configured run cap or ceiling. Command: `set run.maxNewRunsPerDay in .factory/config.json`
- `new-run-spend`: open a new run session after max-tokens or max-cost. Command: `idefactory run --change <change> --new-run`
- `new-run-human`: open a new run session on a stop that a person must decide. Command: `idefactory run --change <change> --new-run`
- `record-setup`: record the test command and governance mode, which are project decisions. Command: `idefactory setup --governance <lightweight|strict> --map unit --argv <part>... (or --no-test)`
- `resolve-capped-lockout`: resolve a lockout written at the rejection cap; a person reviews the findings and decides. Command: `idefactory lockout resolve <id> --resolver <id> --reason "<what the person decided>"`

Stop rules:
- `retry: never`: stop and report. Do not retry.
- `retry: only-after-change`: retry only after the recorded state changes.
- Condition stops (`vacuous-red`, `unchanged-state`, `host-usage-unavailable`, `invalid-budget`) clear when their condition is resolved. Resolve it and run again without `--new-run`.
- `paused` (the wall-clock budget) is not a failure: run again without `--new-run`, in this chat or a later one, and the same session continues.
- Budget stops (`max-agent-steps`, `max-tasks`, `max-failures`) take `--new-run` only within `run.maxNewRuns`. Past the cap, the report names a person.
- `max-tokens` and `max-cost` take `--new-run` only after a person decides.
- `invalid-evidence-input`: the transition was refused before the attempt changed. Read the attempt state again, write the evidence as one JSON object to a file in the operating system's temporary directory outside the project, and run `idefactory attempt preflight <attemptId> <state> --evidence-file <file> --json`. Repeat the transition with that file only when the preflight is `ok` and the attempt state is the one you reasoned about. Stop and report when the state changed, the preflight is not `ok`, another gate applies, or a person must decide. A repeat is never an approval.
- An `unclassified` stop of `attempt transition` whose attempt state did not change: run the same preflight and follow the report it prints.

Authority levels: `agent` (an implementing agent may decide); `independent` (an identity other than the implementer decides); `human` (a person decides). Enforcement labels: `none` (recorded, not checked); `identity` (the command checks the approver identity); `principal` (the command checks a verified principal).

## Protected actions

The approvable actions are `accept`, `complete`, `publish`, `deploy`, `spend`, and `account`. `accept` and `complete` are gates bound to a task and revision. `publish`, `deploy`, `spend`, and `account` are external effects bound to a change and a target.

Before any step with an external effect, run:

```bash
idefactory authorize --change <name> --action <publish|deploy|spend|account> --target <name>
```

It is read-only and exits zero either way. Continue when it reports `authorized: true`, and do not ask whether to proceed. Stop when it reports `authorized: false`. Report the `reason` (`no-approval`, `expired`, `revoked`, `revision-mismatch`, `dirty-worktree`, `same-approver`, `policy-mismatch`, `principal-required`, or `target-mismatch`) and the `approve` command it prints, and ask the human to run it:

```bash
idefactory approve <id> --note "what they are allowing" --change <name> --action deploy --target <name> ...
idefactory revoke <id> --note "why it ended"
```

A human can grant one standing authorization for an action and target with `--standing` (policy version 2) instead of approving each step. A profile `humanGate` of false never waives an external effect.

A rejection is:

```bash
idefactory reject <id> --note "why"
```

Do not run `approve`, `revoke`, or `reject` yourself in order to approve your own request.

## Reflection

`share-report` is a consent action, not an approval. It is answered from the project's `reflection.share` setting, takes no `--change` or `--task`, and has one allowed target:

```bash
idefactory authorize --action share-report --target github:jdanley-bib/ide-factory
```

`idefactory reflect submit` is allowed only when that reports `authorized: true`. When it reports `authorized: false`, stop and report the `reason` (`sharing-off`, `sharing-undecided`, or `target-not-allowed`). The agent does not run `idefactory reflect share on` for itself, and `idefactory approve` rejects `share-report`; only a human turns sharing on, because it is a project decision. `IDEFACTORY_REFLECTION_SHARE=0` turns sharing off on a machine.

## Blocked states

`run`, `next`, `complete`, `attempt transition`, and `sync-tasks` accept `--json`. When one stops without finishing its step it prints a blocked-state report: `invariant` (a `code` and a message), `actor` (`human`, `independent-agent`, `implementing-agent`, or `tooling`), `recovery.options` (each with `supported`, a `command` when supported, `actor`, `requires`, and `resolves`), and `retry` (`safe`, `only-after-change`, or `never`). Exit codes do not change. Branch on the report:

- When an option with `resolves: true` is `supported` and its actor is an agent role, take it.
- When the actor is `human`, ask only when the option needs authority, and quote the report. Do not ask for a decision listed under Standing decisions in the packet or request.
- When `retry` is `never`, stop and do not retry. When it is `only-after-change`, retry only after something recorded has changed. When it is `safe`, retry the same command.
- When `recovery.supported` is false, say that no supported recovery exists, name the human as the actor, and stop.

Standing decisions in a packet are approvals, standing authorizations, red exceptions, methods, and reconciliation decisions still valid for the item. Listing one grants no authority.

## Files you do not rewrite

- Earlier entries in `.factory/decisions.md`
- Agent histories, except to append a new note
- `.factory/governance.md` baseline intent (append decisions instead)

## Lockout

A rejection does not need a lockout. The reviewer records `findings` with the rejection, and below the rejection cap (4 rejected attempts of one work item) the factory opens the next attempt, whose implementer packet lists them. The factory writes a lockout itself, with a `cause`, in three cases: the rejection that reaches or passes the cap (`retry-cap`, resolved by a person), a reviewer identity equal to the implementer (`identity-conflict`), and a check record that is malformed, has an unknown issuer, or names another attempt (`untrusted-evidence`). A person can still create one by hand:

```bash
idefactory lockout create --agent <implementer-id> --reviewer reviewer --reason "what failed"
```

`--agent`, `--reviewer`, and `--resolver` take identities of 1 to 128 characters from letters, digits, `.`, `_`, `@`, `:`, `+`, and `-`, starting with a letter or digit; `--reviewer` is required. `idefactory lockout --agent ...` remains a create alias. Creation prints a lockout id and writes immutable event data; it does not delete product files.

Resolve an active lockout (or a legacy `*lockout*.md` basename) with a distinct resolver:

```bash
idefactory lockout resolve <id> --resolver <id> --reason "what changed"
```

The resolver is any identity other than the locked agent. A `retry-cap` lockout is a human gate: the `run` report names a person, and an agent stops and quotes it. Resolving it does not grant new attempts; a person starts the next one, and a rejection of it locks again. Under governance policy version 2 the resolver must be a verified principal, and `resolve` refuses one that is not. The factory does not verify that the resolver is a person, so the record names an identity.

The lead assigns a later attempt; the same session does not quietly continue as if the review passed.

## Reopen an accepted attempt

When an `accepted` attempt needs a reviewed method or exception for a named kind, `idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` returns it to `awaiting-review` for those kinds. The identity must differ from the implementer, and under governance policy version 2 it must be a verified principal. It is allowed twice at most and never after finalization starts. The earlier verdict stays in the review history and does not count, so a reviewer, who is not locked out, must accept again. Reopen does not waive passing verification, review, lockouts, or human gates.

## Abandon a live attempt

When a live attempt cannot be rejected and a replacement must start, conclude it without a verdict:

```bash
idefactory attempt abandon <attemptId> --by <id> --reason "what stopped the attempt"
```

Abandon needs an identity other than the implementer, so `--by` must differ from the implementer's id. Under governance policy version 2 it must equal the verified principal subject, which `--principal-provider` and `--principal-subject` confirm. Abandon keeps every evidence record, grants no verdict, and does not bypass a lockout, HALT, or the retry cap; it refuses each of them. A later `idefactory attempt start` replaces the abandoned attempt, with cause `after-abandon`. The authority table marks abandon `independent`, so an identity other than the implementer may run it.

## Notify people who must act

A stop that needs a person can reach them without a terminal. `idefactory approvals pending [--json]` lists the open stops with level `human` and the approvals in force with their time left, and writes nothing. Optional `notify` hooks in `.factory/config.json` run once when a human-level stop is recorded, and `idefactory approvals pending --notify` sends one reminder per approval and hook inside `reminderWindowMinutes` of expiry. A hook only informs: it holds no authority, receives codes and ids only, and its failure changes no exit code, stop, or gate. A hook's output is never an approval.

Settings go in `.factory/config.json`:

```json
{
  "notify": {
    "reminderWindowMinutes": 120,
    "timeoutSeconds": 5,
    "hooks": [
      { "id": "desktop", "kind": "command", "argv": ["notify-send", "idefactory", "{change}/{task} needs a person: {invariant}"] },
      { "id": "teams", "kind": "webhook", "urlEnv": "IDEFACTORY_TEAMS_WEBHOOK", "on": ["blocked", "reminder"] }
    ]
  }
}
```

Desktop recipes, each a `command` hook with an argv array and no shell. Linux: `["notify-send", "idefactory", "{change}/{task}: {invariant}"]`. macOS: `["osascript", "-e", "display notification \"{change}/{task}: {invariant}\" with title \"idefactory\""]`. Windows: `["powershell", "-NoProfile", "-Command", "New-BurntToastNotification -Text 'idefactory', '{change}/{task}: {invariant}'"]` with the BurntToast module installed. A placeholder fills one argv element and cannot add arguments, and the payload is also on standard input as JSON.

Teams recipe: create a Workflows webhook ("When a Teams webhook request is received") that posts a message to a channel or chat from the `change`, `task`, `invariant`, and `command` fields, and keep its URL out of the repository: `export IDEFACTORY_TEAMS_WEBHOOK='https://...'` in the shell or service that runs `idefactory`. The `webhook` hook reads that variable when it sends and never stores the URL.

Reminders need a scheduler, because the factory runs no background process. Run `idefactory approvals pending --notify` every 15 minutes: `*/15 * * * * cd /path/to/project && idefactory approvals pending --notify` in cron, an `OnCalendar=*:0/15` systemd timer, a launchd job with `StartInterval` 900, or a Task Scheduler task that repeats every 15 minutes.

## Halt

If `HALT` exists at the project root, stop. The human clears it with `idefactory resume`.

The IDE session model does the work.

A red that is not genuine, because it was recorded after implementation or failed on a fixture error, is withdrawn with `idefactory red invalidate` (see `factory-build`). The withdrawal grants nothing, and a waiver does not replace passing verification, distinct review, or lockouts.
