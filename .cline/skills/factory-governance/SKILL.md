---
name: factory-governance
description: >
  Enforce factory approvals, halt, and reviewer lockout. Use when work needs
  spend, publishing, deployment, a human decision, or a rejected review.
---

# Factory governance

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. Add `--json` for structured output (e.g. `idefactory help approve`, `idefactory help lockout`, `idefactory help approvals pending`). Do not read the CLI source to learn usage.

## Pull requests

The only legal pull-request steps are `idefactory pr open <change>`, `idefactory pr comment <attemptId>`, and `idefactory pr capture <change>`.
The agent never merges. It does not open or edit a pull request through the Grok Build pull-request tool or a hand-written `gh pr create` or `gh pr edit`.

## Routine steps and external effects

When the human asks you to run, or to run the full pipeline, for a change, that request covers `sync-tasks`, `run`, `verify`, and `complete` for that change, with the attempt, red, and method records they involve. Do not ask again before each of them. The cover ends when the run stops and does not extend to another change.

These still wait for a separate human request: `approve` (the human's own record; never run it for yourself), `ci scaffold`, archive, and spec sync. Pass `--new-run` only after a budget stop or `retry-cap`, and only while the change is under `run.maxNewRuns`. `vacuous-red` clears on the next run, and `unchanged-state` clears once its condition is resolved, so run again without `--new-run`.

The cover does not waive a true profile human gate, an active lockout, `HALT`, a run budget stop, or independent review.

Before any action with an external effect (publish, deploy, spend, creating an account), run `idefactory authorize` and proceed only when it reports `authorized: true`. When it reports `authorized: false`, stop and report the reason and the `approve` command. When it reports `authorized: true`, do not ask whether to proceed.

## Blocked states and authority

Read the report with `--json` before acting. Take the first `supported` option with `resolves: true` whose authority is `agent` or `independent` (using a non-implementer identity for `independent`). Stop and quote the report to a person only for `human` gates. Do not ask for a decision listed under Standing decisions. See `.factory/stop-rules.md` for the full human-gate table, stop rules, retry classes, and recovery guidance.

## Protected actions

Approvable actions: `accept` and `complete` (task + revision gates), `code-review` (task + revision gate for tier-required human code review; never waived by `humanGate: false`), and `publish`, `deploy`, `spend`, `account` (external effects bound to change + target; never waived by `humanGate: false`).

Before any external effect, run `idefactory authorize --change <name> --action <publish|deploy|spend|account> --target <name>`. It is read-only: continue when `authorized: true`, or stop on `authorized: false` and report the `reason` and `approve` command and ask the human to run it (`idefactory approve`, `idefactory revoke`, `idefactory reject`; policy v2 supports `--standing`). Do not run `approve`, `revoke`, or `reject` yourself to approve your own request.

For the human plan review gate (`planReview` in `.factory/tiers.json`, default `false` for `T0` and `true` for `T1`–`T3`), a human approves the `value-brief.md` and `tasks.md` digest with `idefactory plan approve <change> --approver <id> --note "<why>"` (verified principal required under policy v2) before `sync-tasks` creates items or after edits invalidate the digest. Do not run `plan approve` yourself.

For the PO acceptance gate (`outcomeAcceptance` in `.factory/tiers.json`, default `false` for `T0` and `true` for `T1`–`T3`), the PO agent records `idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id>` bound to the demo and slice criteria, and a human PO records `idefactory accept <attemptId> --by <id>` (verified principal required under policy v2; never the implementer or the PO agent) before `complete` finishes a gated slice. Do not run `accept` yourself.

## Reflection

Run `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` before submitting; `idefactory reflect submit` is allowed only when that reports `authorized: true`. On `false` (for example `sharing-off`), stop and report the `reason`. The agent does not run `idefactory reflect share on` for itself; only a human turns sharing on, because it is a project decision (`IDEFACTORY_REFLECTION_SHARE=0` disables it locally).

## Files you do not rewrite

- Earlier entries in `.factory/decisions.md`
- Agent histories (append only)
- `.factory/governance.md` baseline intent (append decisions instead)

## Lockout

Below the rejection cap (4 rejected attempts per work item), a clean rejection automatically opens the next attempt with findings listed in its packet. The factory writes a lockout automatically for: `retry-cap` (human gate), `identity-conflict`, and `untrusted-evidence`. A person can still create one by hand (`idefactory lockout create --agent <id> --reviewer <id> --reason "what failed"`).

Resolve with `idefactory lockout resolve <id> --resolver <id> --reason "what changed"`. The resolver is any identity other than the locked agent; under governance policy version 2 it must be a verified principal. The factory does not verify that the resolver is a person, so the record names an identity. A `retry-cap` lockout still stops for a person.

## Reopen and abandon

- **Reopen**: `idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` returns an `accepted` attempt to `awaiting-review` (distinct identity, verified principal under policy v2, max twice, never after finalization starts). Earlier verdict moves to history; reviewer must accept again.
- **Abandon**: `idefactory attempt abandon <attemptId> --by <id> --reason "text"` concludes a live attempt without a verdict. Abandon needs an identity other than the implementer (`independent` authority; verified principal under policy v2). It keeps every evidence record, grants no verdict, and does not bypass a lockout, HALT, or the retry cap.

## Notifications and Halt

- `idefactory approvals pending [--json]` lists open `human` stops and expiring approvals without writing; `--notify` runs configured `"notify"` hooks in `.factory/config.json` (e.g. `notify-send`, `osascript`, `BurntToast`, `IDEFACTORY_TEAMS_WEBHOOK` from an env var; schedule `idefactory approvals pending --notify` via `cron` or Task Scheduler; see `idefactory help approvals pending`). Hooks only inform and never grant authority.
- If `HALT` exists at the project root, stop. The human clears it with `idefactory resume`.
- Withdraw a non-genuine red with `idefactory red invalidate` (see `factory-build`); a waiver never replaces passing verification, distinct review, or lockouts.

The IDE session model does the work.
