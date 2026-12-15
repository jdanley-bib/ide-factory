---
name: factory-review
description: >
  Review the current factory task as a different role. Use when the user says /factory-review or asks for an independent review of a factory task. The IDE session model does the work.
---

# Factory review

Follow the `factory-coordinator` skill, then the reviewer charter and the `factory-governance` skill.

The IDE session model does the work. No model launcher is run. Read only the reviewer charter. You are a different role from the implementer.

Accept only when the attempt's recorded evidence satisfies the work item, as the review step of the `factory-build` skill describes: every required verification check is `valid` in `idefactory verify status <attemptId>`, each scenario in the packet's Scenarios section is satisfied by the diff and validated by a test, the diff achieves the slice outcome (or proposal Why) without violating the value brief's non-goals (`openspec/changes/<change>/value-brief.md` when present), and a stored `no-red` method has a recorded `ACCEPT` review. A missing red is not a reason to reject.

Record both `outcome` (`met`, `partly`, or `not met`) and `proportionality` (`fine`, `excessive`, or `insufficient` for the work item's risk tier) when accepting an attempt via `idefactory attempt accept <attemptId> --by <id> --outcome <value> --proportionality <value> [--note <text>]` (or in `--evidence-file`). An attempt with `outcome` `not met` cannot be accepted, and `outcome` `partly` requires non-empty `notes`.

Reviewer acceptance is not PO acceptance: for tiers with `outcomeAcceptance` on, the Product Owner agent then records `idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id>` against the demo, and only a human records `idefactory accept <attemptId> --by <id>`. Never run `accept` yourself; `complete` refuses a gated slice until both records exist.

Before you record the verdict, check the evidence with `idefactory attempt preflight <attemptId> accepted --evidence-file <path>` (or `rejected`). It changes nothing and reports what the transition would refuse, so a refused transition does not cost a step.

On rejection, record the verdict and its findings with `idefactory attempt transition <attemptId> rejected --evidence-file <file>`, where the file holds one JSON object with `reviewerId`, `verdict` of `REJECT`, `notes`, and `findings`: a list of records, each with `id`, `location`, `severity` (`blocker`, `major`, or `minor`), `evidence`, and `requiredChange`. Do not create a lockout. Below the rejection cap the factory opens the next attempt and lists the findings in its implementer packet; it writes a lockout itself only at the cap or for an integrity violation.

A security reviewer who rejects work in `security-checking` records the rejection as a transition: `idefactory attempt transition <attemptId> rejected --evidence-file <file>`, where the file holds one JSON object such as `{"verdict": "REJECT", "securityReviewerId": "<id>"}`. The `securityReviewerId` must differ from the implementer, and the transition is refused without the verdict or the identity. Add `findings` as for a review rejection. Do not create a lockout.

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help verify status` and `idefactory help lockout` list what those commands take. Add `--json` for structured output. Do not read the CLI source to learn usage.

## Routine steps and external effects

When the human asks you to run, or to run the full pipeline, for a change, that request covers `sync-tasks`, `run`, `verify`, and `complete` for that change, with the attempt, red, and method records they involve. Do not ask again before each of them. The cover ends when the run stops and does not extend to another change.

These still wait for a separate human request: `approve` (the human's own record; never run it for yourself), `ci scaffold`, archive, and spec sync. Pass `--new-run` only after a budget stop or `retry-cap`, and only while the change is under `run.maxNewRuns`. `vacuous-red` clears on the next run, and `unchanged-state` clears once its condition is resolved, so run again without `--new-run`.

The cover does not waive a true profile human gate, an active lockout, `HALT`, a run budget stop, or independent review.

Before any action with an external effect (publish, deploy, spend, creating an account), run `idefactory authorize` and proceed only when it reports `authorized: true`. When it reports `authorized: false`, stop and report the reason and the `approve` command. When it reports `authorized: true`, do not ask whether to proceed.

## Blocked states and authority

Read the report with `--json` before acting. Take the first `supported` option with `resolves: true` whose authority is `agent` or `independent` (using a non-implementer identity for `independent`). Stop and quote the report to a person only for `human` gates. Do not ask for a decision listed under Standing decisions. See `.factory/stop-rules.md` for the full human-gate table, stop rules, retry classes, and recovery guidance.

