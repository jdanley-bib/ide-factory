---
name: factory-run
description: >
  Bounded multi-task factory orchestration. Use when the user says /factory-run,
  run the factory until a gate, or asks the squad to carry an OpenSpec change
  through multiple work items. Human-started only. The IDE session model does the work.
---

# Factory run

Human-started bounded orchestration for one OpenSpec change.

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. Add `--json` for structured output (e.g. `idefactory help run`, `idefactory help attempt`, `idefactory help attempt transition`). Do not read the CLI source to learn usage.

## Loop

1. If `HALT` exists, stop.
2. Run:

```bash
idefactory run --change <name> --until human-gate
```

Each iteration resumes the persisted session without resetting budgets. `run` stops before starting an attempt if `idefactory requirements <change> <task>` has a problem. Optional human-configured flags: `--max-tasks N`, `--max-agent-steps N`, etc.

3. Interpret the exit code:
   - `0` — clean stop (all done, `human-gate` when a task has a true profile `humanGate`, or a persisted stop such as `max-agent-steps`, `max-tasks`, `paused`, `max-failures`, `unchanged-state`, `vacuous-red`, `infrastructure-failure`, `baseline`, `retry-cap`). Summarize and stop. Do not continue after `retry-cap`.
   - `1` — error (lockout, blocked deps, rejection, invalid session/budget). Report and stop.
   - `2` — needs an agent step. Read the orchestration request JSON.

4. For exit `2`:
   - Spawn **one** IDE subagent for the request role with only that role's charter, history, the request, and named OpenSpec files. Use `modelProfile` as a host hint; never call a model HTTP API.
   - Advance the attempt with zero-JSON intent commands: `idefactory attempt begin`, `idefactory attempt ready`, `idefactory attempt handoff`, `idefactory attempt accept`, and `idefactory attempt reject`.
   - When calling `idefactory attempt transition` directly (for example with structured `findings`), pass `--evidence-file <path>` pointing to a JSON file in the operating system temporary directory, not inside the project, and remove that file after the command whether it succeeds or fails. `--evidence` takes inline JSON (discouraged on Windows PowerShell 5.1); `--evidence-file` takes only a file path; give only one of the two.
   - If the request action is `complete`, run `idefactory complete <change> <id> --attempt <id>`.

5. Repeat from step 2 until exit `0` or `1`. A `quick` route still requires the reviewer and `complete`.

## Sessions, stops, and diagnostics

- `paused` is not a failure: the next `run` continues the same session without `--new-run`. Condition stops (`vacuous-red`, `unchanged-state`) also continue without `--new-run`. `idefactory run --change <name> --resume` continues a paused session or refuses without creating anything. Idle sessions past `run.idleAbandonAfterMs` (default 2 hours) are abandoned and continued from checkpoint automatically.
- New session (human only): budget stops (`max-agent-steps`, `max-tasks`, `max-failures`) and `retry-cap` wait for `idefactory run --change <name> --new-run`, bounded by `run.maxNewRuns` (default 3). Past the cap, or after `max-tokens` / `max-cost`, a person decides. Never pass `--new-run` after `vacuous-red`.
- Read blocked reports (`actor`, `supported`, `retry` = `safe` / `only-after-change` / `never`) and follow Standing decisions — do not ask for decisions already recorded there.
- Held items (deferred or dropped) are skipped; inspect with `idefactory sync-tasks <change> --plan`.
- Read-only reports: `idefactory autonomy report` and `idefactory insights`.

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

## Reflection

When the run stops, run `idefactory reflect run` and commit `.factory/reflections/` with your work. `idefactory reflect submit` runs only in a local session, never in a cloud run, and only when `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` reports `authorized: true`. Do not run `idefactory reflect share on` for yourself.

## Never

- Do not start this loop unattended or on a timer (cloud runs follow `factory-cloud`).
- Do not wrap `s4c watch` or any Ralph execute loop, modify `.squad/`, or invent an OpenSpec product change.
