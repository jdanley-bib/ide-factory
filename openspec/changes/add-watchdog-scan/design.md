# Design: add-watchdog-scan

## Context

`src/lib/run-session.mjs` persists open, paused, abandoned, and closed sessions under `.factory/orchestration/runs/` with `startedAt`, `lastObservedAt`, `segmentStartedAt`, `stopReason`, `checkpoint`, and `resumeCount`. `src/lib/event-log.mjs` stores control events in `.factory/observability/events.jsonl`. `src/lib/writer-lease.mjs` separates read-only commands (`status`, `insights`, `approvals pending`) from mutating commands.

## Goals / Non-Goals

- **Goals:**
  - `idefactory watchdog scan [--json]` is strictly read-only, idempotent, and launches no model.
  - Identify stalled sessions whose time since last activity/event exceeds `watchdog.stallThresholdMinutes` (default `30` minutes, configurable in `.factory/config.json`).
  - Recommend one deterministic action per stalled session: `resume`, `restart-with-fresh-context`, or `escalate`.
  - `idefactory watchdog ack <runId> --action <action> --actor <id> --reason "<why>"` appends a `watchdog.acked` control event (codes/ids only; reason stored in ledger or omitted from code-only event) and removes the session from the stalled list until newer unacknowledged stall activity occurs.
  - Provide a 15-minute automation prompt and schedule recipe in `docs/watchdog-automation.md` and extend `factory-cloud` skill.
- **Non-Goals:**
  - Launching a model from the CLI.
  - Implementing a built-in daemon or scheduler.

## Decisions

### 1. Stall detection and threshold
- `watchdog.stallThresholdMinutes` in `.factory/config.json`: integer `5..1440`, default `30`.
- Candidate sessions: sessions with `status` in `['open', 'paused']` (or closed with a recoverable condition stop such as `loop-detected` / `unchanged-state` when not yet superseded by a newer session for the same change).
- Last activity time: max of `lastObservedAt`, `segmentStartedAt`, `startedAt`, and the latest attempt update / control event for that `runId` or `change`.
- A candidate is stalled when `now - lastActivityMs >= thresholdMs` and no `watchdog.acked` event for that `runId` exists at or after `lastActivityMs`.

### 2. Recommended action rules
- `resume`: paused session (`wall-clock`) or open session with a checkpoint and no `loop-detected` / `max-failures` / human-gate stop, and `resumeCount < 3`.
- `restart-with-fresh-context`: session stopped with `loop-detected` or `unchanged-state`, or open session without a usable checkpoint / after repeated resumes (`resumeCount >= 3`).
- `escalate`: session blocked on a human gate, lockout, `new-run-cap`, `max-tokens`, `max-cost`, or already acknowledged for `restart-with-fresh-context` without progress.

### 3. Read-only scan & mutating ack
- `watchdog scan` is classified `READ_ONLY` in `src/lib/writer-lease.mjs` and writes nothing. Running it twice with no state change prints the exact same plan (modulo `generatedAt` timestamp) and exits `0` even when empty (`stalled: []`).
- `watchdog ack` is classified `MUTATING` in `src/lib/writer-lease.mjs` (holds the writer lease). It validates `runId` exists, `--action` is one of `resume`, `restart-with-fresh-context`, `escalate`, and `--actor` / `--reason` are non-empty, then appends `{ type: 'watchdog.acked', time, runId, change, action, actor }` to `.factory/observability/events.jsonl` (omitting raw reason text from the code-only event log, and writing the reason to the local ledger).

### 4. Automation recipe and `factory-cloud` skill
- Add `docs/watchdog-automation.md` with a 15-minute schedule recipe (cron / Cursor Automation) and the exact agent prompt: run `idefactory watchdog scan --json`, for each item run the recommended command or escalate, then run `idefactory watchdog ack`.
- Extend `templates/skills/factory-cloud/SKILL.md` with a short watchdog section and regenerate adapter copies.

## Open Questions

1. **Default stall threshold:** Confirm `watchdog.stallThresholdMinutes` default `30` minutes (valid range `5..1440`).
2. **Candidate session statuses:** Confirm scanning `open`, `paused`, and latest-for-change `loop-detected` / `unchanged-state` sessions (ignoring `closed` sessions that already finished or were superseded by a newer run).
3. **Action escalation threshold:** Confirm recommending `resume` when `resumeCount < 3`, `restart-with-fresh-context` on `loop-detected` / `unchanged-state` or `resumeCount >= 3`, and `escalate` on human gates / lockouts / spend ceilings / repeated acks without progress.
4. **Ack reason storage:** Confirm keeping `watchdog.acked` in `events.jsonl` code-only (`runId`, `change`, `action`, `actor`, no free-text reason) while recording the reason in `.factory/ledger.jsonl` (matching the existing event-log privacy rule).
