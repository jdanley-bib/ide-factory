---
name: factory-cloud
description: >
  Carry one OpenSpec change through the factory from a cloud agent that an
  automation began after a human moved its Azure DevOps story to the ready
  state. Use when the automation prompt names a work item and a change, or
  asks for a board claim. The IDE session model does the work.
---

# Factory cloud run

A human moved the change's story to the ready state — that move is the request for this change only. `factory-cloud` handles Ready **implement** work only; work items in a triage state (`board.states.triage`) belong to `factory-triage` and must not enter the implement loop until triage is approved. The IDE session model does the work (`idefactory` never runs a model or contacts Azure DevOps directly).

<!-- idefactory:owned -->

## How Azure DevOps is reached

No Azure DevOps token is on this machine. Azure DevOps is reached only through this agent's own Azure DevOps MCP connection, the one the automation that started this run gave it.

- **Reads**: call the MCP read, save the result to a file in the operating system temporary directory, not inside the project, and pass it to `idefactory`. Remove temp files afterward so the worktree stays clean.
- **Writes**: `idefactory` prints a numbered **plan** (tool name, exact arguments, and plan id). Call each operation unchanged, in order, then run `idefactory mcp ack <planId>`. Pass created ids via `--result-file <path>` (`{"workItemId": <id>}` or `{"pullRequestId": <id>}`), never inline `--result`.
- Allowed MCP writes are strictly the plan's operations: `wit_work_item_write`, `wit_work_item_comment_write`, `wit_work_item_link_write`, `repo_pull_request_write`, `repo_pull_request_thread_write`. Never call these with `autoComplete`, `mergeStrategy`, `bypassReason`, `deleteSourceBranch`, `vote`, `status`, `reviewerIds`, or `isDraft`. Never use `update_status`, `update_reviewers`, `vote`, or an abandon or `unlink` operation.

## Watchdog scan

When started on a 15-minute watchdog schedule (see `docs/watchdog-automation.md`): run `idefactory watchdog scan --json`; if `stalled` is non-empty, follow each `recommendedAction` (`resume`, `restart-with-fresh-context`, or `escalate`) and acknowledge with `idefactory watchdog ack <runId> --action <action> --actor watchdog-automation --reason "<summary>"`.

## When an operation fails

Judge each failure and record it before repeating (`idefactory help mcp record` lists all causes, decisions, and read-back rules):
1. For `repeat: check-first` operations, run the named read-back first to see if the effect landed.
2. Record the failure and decision via `idefactory mcp record <planId> --operation <n> --outcome failed --cause <cause> --decision <decision> [--readback <present|absent|unavailable>] --note "<why>"`:
   - `retry`: a safe-to-repeat operation failed transiently.
   - `retry-after-readback`: a check-first operation whose read-back found the effect absent.
   - `skip-applied`: a check-first operation whose read-back found the effect present.
   - `replan`: the plan is stale (rerun the planning command to get a fresh plan).
   - A 409 or a revision error on the first operation of a claim means another run claimed the story first. Record `--cause conflict --decision abandon` and stop.
3. After a successful repeat (or `skip-applied`), record `--outcome applied`. `idefactory mcp ack` refuses while any operation is unresolved.
4. Retries are capped (`mcp.maxOperationAttempts`, default 3). On `operation-retry-cap` or `escalate`, run `idefactory board report <change>`, apply and ack its plan, and stop for a human.
5. A failed read (MCP read or `git push`) can be retried unchanged: Repeat it up to three times (4s/8s waits for push), then stop and report.

## 1. Claim and branch

Read `.factory/team.md`, `.factory/routing.md`, `.factory/governance.md`, and recent `.factory/decisions.md`. Work on the payload's `change` only. If `HALT` exists, still run `board claim` (it plans a move to blocked), apply that plan, and stop.

1. Read the story with `wit_work_item` (`get`), save to a temp file, and run:
   `idefactory board claim <change> --work-item <id> --snapshot <file> --revision <revision> --run-url <url> --json`
2. If `plan` is present, apply and ack it first. Continue only on `decision` `start` or `resume` using the returned `next` command. Pass `--new-run` only when the claim decision is `resume`. Stop on `skip`, `duplicate`, `not-ready`, or `halted`.
3. Check out and push all commits to `factory/<change>`:
   `git fetch origin && (git checkout -B factory/<change> origin/factory/<change> || git checkout -B factory/<change>)`

## 2. Run, deliver, and stop

Follow the `factory-run` loop with the claim's `next` command (one subagent per role, distinct reviewer, zero-JSON `attempt` intent commands).
- After each `idefactory complete`, commit, push `factory/<change>`, and run `idefactory board report <change>` (apply & ack plan).
- After recording a reviewer or security-reviewer verdict on an existing PR, run `idefactory pr comment <attemptId>` (apply & ack plan).
- On exit `0` or `1`: commit and push `factory/<change>`; if all items are done, run `idefactory pr open <change>` (apply & ack with `pullRequestId`); run `idefactory board report <change>` (apply & ack); summarize and stop.
- Capture human PR comments with `repo_pull_request_thread` (`list`) → temp file → `idefactory pr capture <change> --threads-file <file>`.

## Blocked states

`run`, `next`, `complete`, `attempt transition`, and `sync-tasks` accept `--json`. When the actor is `human`, stop. See `.factory/stop-rules.md` for blocked-state reports, retry classes, and human gates, and quote human-actor reports in `board report`.

## External effects

Before any publish, deploy, spend, or account action, run `idefactory authorize --change <change> --action <publish|deploy|spend|account> --target <name>` and proceed only when it reports `authorized: true`. On `false`, stop and include `reason` + `approve` command in `board report`.

## Pull requests and board writes

- Write to the story only via plans from `board claim`, `board report`, `board comment`, and `board transition`. Never move the story to the ready state or to a done state, and never paste check logs or tokens.
- Legal PR steps are only `idefactory pr open <change>`, `idefactory pr comment <attemptId>`, and `idefactory pr capture <change>`. The agent never merges. Never call non-plan PR tools (`gh`, `az`, or host PR tools).

## Reflection

When the run stops, run `idefactory reflect run` and commit `.factory/reflections/` on `factory/<change>`. Never run `idefactory reflect submit` in a cloud run, and never run `idefactory reflect share on`.

## Never

- Do not run `idefactory approve`, Do not run `idefactory lockout resolve`, Do not run `idefactory resume`.
- Do not run `idefactory red waive` or `idefactory red reuse`.
- Do not edit a plan, a plan file under `.factory/mcp/`, OpenSpec artifacts, or any change other than the claimed one.
