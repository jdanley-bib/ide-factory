---
name: factory-status
description: >
  Show factory team, OpenSpec, and work queue status. Use when the user says /factory-status or asks for factory status. The IDE session model does the work.
---

# Factory status

Follow the `factory-coordinator` skill.

The IDE session model does the work. No model launcher is run.

1. If `.factory/team.md` is missing, tell the human to run `idefactory init` and stop.
2. Run `idefactory status` and report what it prints.
3. Do not edit product code.

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help status` lists what status reports. Add `--json` for structured output. Do not read the CLI source to learn usage.

## Routine steps and external effects

When the human asks you to run, or to run the full pipeline, for a change, that request covers `sync-tasks`, `run`, `verify`, and `complete` for that change, with the attempt, red, and method records they involve. Do not ask again before each of them. The cover ends when the run stops and does not extend to another change.

These still wait for a separate human request: `approve` (the human's own record; never run it for yourself), `ci scaffold`, archive, and spec sync. Pass `--new-run` only after a budget stop or `retry-cap`, and only while the change is under `run.maxNewRuns`. `vacuous-red` clears on the next run, and `unchanged-state` clears once its condition is resolved, so run again without `--new-run`.

The cover does not waive a true profile human gate, an active lockout, `HALT`, a run budget stop, or independent review.

Before any action with an external effect (publish, deploy, spend, creating an account), run `idefactory authorize` and proceed only when it reports `authorized: true`. When it reports `authorized: false`, stop and report the reason and the `approve` command. When it reports `authorized: true`, do not ask whether to proceed.

## Blocked states and authority

Read the report with `--json` before acting. Take the first `supported` option with `resolves: true` whose authority is `agent` or `independent` (using a non-implementer identity for `independent`). Stop and quote the report to a person only for `human` gates. Do not ask for a decision listed under Standing decisions. See `.factory/stop-rules.md` for the full human-gate table, stop rules, retry classes, and recovery guidance.

