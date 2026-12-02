# Design

## Context

Three record sets already exist and none needs a migration:

- Attempt files in `.factory/attempts/` hold `history[]` (a timestamp per state: `planned`, `assigned`, `implementing`, `red-confirmed`, `verifying`, `awaiting-review`, `accepted`, `finalized`, plus `security-checking` and `rejected`), `evidence.verification[]` and `evidence.red` (each with `startedAt`, `finishedAt`, `exitCode`, `timedOut`), and the review verdict.
- `.factory/observability/events.jsonl` holds control events: stops, approvals, completions, exceptions, lockouts.
- Run sessions in `.factory/orchestration/runs/` hold `agentSteps`, `completedTasks`, `failureCount`, `stopReason`, and optionally `hostTokens` and `hostCost`.

In this repository there are 86 attempt files (84 finalized, 2 rejected, 5 with a security-checking step) but only 22 `work.completed` events, so the event log is not a complete count of anything. Attempt records are the source for flow and quality, and events are used only for friction.

See proposal.md - Why for the motivation.

## Goals / Non-Goals

**Goals:**
- One pure module that turns loaded records into a report, so the command, tests, and `factory-reflection` share it.
- Honest numbers: say when a figure is small, incomplete, or not observable.
- No new state and no new input.

**Non-Goals:**
- New events or new record fields beyond the tool label.
- Real-time monitoring or alerts.

## Decisions

**1. `src/lib/insights.mjs` is pure over loaded records.** A loader reads the three record sets and returns `{attempts, events, sessions, unreadable}`; `buildInsights(records, options)` returns the report object; the command renders it. `factory-reflection` calls `buildInsights` directly. Alternative: have the command read files as it goes. Rejected because the detectors in `factory-reflection` need the same numbers without parsing text.

**2. Flow and quality come from attempts, friction from events.** Attempt history covers every attempt, including those before the event log existed. Alternative: add `attempt.state-changed` events. Rejected because it would duplicate `history[]` and leave all existing attempts uncovered.

**3. Active time is a gap rule, not a guess about presence.** For one attempt, collect every timestamp (history entries, and the start and finish of each red and verification run), sort them, and walk consecutive pairs. A pair whose gap is at most the limit adds its gap to active time; a longer gap adds nothing. A verification interval always adds its whole length. Per-state time uses the same walk restricted to the span of that state. The factory cannot know when someone stepped away, so the limit is a stated parameter (`insights.idleGapMinutes`, default 30) and elapsed time is always shown beside active time. Alternative: wall clock only. Rejected because one overnight attempt would dominate every mean.

**4. Medians and nearest-rank percentiles, guarded by sample size.** Means are not reported. The 90th percentile is null below five samples. Alternative: report it always. Rejected because three attempts make a misleading "p90".

**5. Tokens are `observable: false` unless the session recorded host usage.** `run-session.mjs` already carries `hostTokens` and `hostCost` when the invocation exposes them. The report sums them and names the source. It never estimates, and never accepts a number from the agent about its own usage. Alternative: skill-instructed self-report. Rejected: unverifiable, and it asks the session to do work for the report.

**6. The tool label is recorded when a record is created.** `createAttempt` and the run-session opener write `tool` using the resolver from `selectable-ide-tools`. `readRunSession` rebuilds the session from a whitelist of keys, so `tool` must be added there or it is dropped on the next write. Records without it read as `unknown`. Alternative: infer the tool from `implementerId`. Rejected because identities are free-form.

**7. Friction reuses the autonomy reader.** The intervention counts come from the existing autonomy report builder, so the two reports cannot disagree. Alternative: recount in insights. Rejected for the same reason.

**8. Grouping is a thin layer.** `--by week|change|tool` partitions the attempt set (and the sessions and events that belong to it by change and time) and runs the same builder per partition. Groups are listed in sorted order so output is deterministic.

**9. Sorted, deterministic output.** Attempt files are read in sorted name order and keys are emitted in a fixed order, so two runs over the same records produce identical text and JSON, which is what the tests compare.

## Risks / Trade-offs

- [Active time is still an approximation] → The idle-gap limit and both figures are always shown, and the scope line says so.
- [The event log is incomplete in older projects] → Friction counts say they are "recorded events" and the report prints `eventsRead`; flow and quality do not depend on events.
- [Clock skew or a record written out of order gives a negative gap] → A negative gap contributes zero and the attempt is counted as incomplete.
- [Older attempts lack the tool label, so by-tool is mostly `unknown` at first] → Stated in the output; it improves as new attempts are recorded.
- [Reading every attempt file does not scale forever] → At hundreds of files this is milliseconds; a cache is out of scope until measured.

## Migration Plan

None. The command works on existing projects immediately. New attempts and sessions carry the tool label; old ones read as `unknown`. Rollback is removing the command; the `tool` field is ignored by older versions that read the records.

## Open Questions

- Should the idle-gap limit differ for cloud runs, where nobody is typing? It can be set per project through config, so this can wait for real data.
