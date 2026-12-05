# Design

## Context

A run session is one JSON file per run id under `orchestration/runs/`. It already holds the counters, budgets, the last request fingerprint, the counted failure ids, and the baselines. Its status is `open` or `closed`, and a `closed` stop reason of `wall-clock` is sticky: only `--new-run` clears it, within `run.maxNewRuns`. The cap counts session files for the change.

After #67 the sessions live in the run-state store. That is `<git common dir>/idefactory/` under `state.location: local` and `.factory/` under `project`. `factoryPath(project, 'orchestration', 'runs')` already resolves the right place, and the writer lease sits in the same store. The proposal records what that means for the checkpoint.

## Goals / Non-Goals

**Goals:**
- A time-budget stop or an interrupted chat leaves a checkpoint, and the next `run` continues without a human decision or a spent cap.
- A resumed session is still bounded, and only one process continues a checkpoint.
- Nothing new is tracked in git, and no new store is needed.

**Non-Goals:**
- Scheduled runs, stuck-run detection, per-work-item budgets, and a shared or cloud store (see the proposal).
- Replaying a run. A resume continues from live state and does not restore it.

## Decisions

**D1. The checkpoint is a field of the session, not a file or a store.** Most of its content is already in the session, and the session already moves with `state.location`. A separate file would need its own atomic write, its own cleanup, and a second place that can disagree with the session. One write of the session at each request keeps the counters and the checkpoint consistent by construction. Alternative: a `checkpoints/` file per run. Rejected because it adds a path to the B1 moved set for no gain.

**D2. New capability `run-checkpoints`, rather than folding into `bounded-run-sessions`.** The checkpoint, resume, and abandonment rules are one cohesive behavior that three other changes (#77, #87, #99) will build on. `bounded-run-sessions` keeps the budget and stop-reason rules, and only the six requirements that name `wall-clock` or the cap change there. Alternative: fold everything into `bounded-run-sessions`, which is already the largest spec.

**D3. `paused` is a status, with stop reason `paused` and a `pauseCause`.** `closed` means a stop that a human or a condition must clear. A pause needs neither, so a separate status keeps `STICKY_STOP_REASONS` and the `closed`-only readers (the autonomy report, the board, the unrecorded-stop check) correct without special cases. `paused` maps to no blocked invariant in `STOP_REASON_CODES`, so no blocked report is recorded. `pauseCause` leaves room for another time-based pause later. This change uses only `wall-clock`.

**D4. The wall-clock budget is per segment, other budgets stay lifetime.** If the clock kept running from the session start, a resume would pause again at once. Resetting only the wall clock keeps the session bounded by agent steps, completed tasks, and failures, which are the budgets that stop runaway work. New session fields: `segmentStartedAt` and `resumeCount`. The wall-clock check uses `segmentStartedAt` and falls back to `startedAt` for older files. The clock-regression check applies to the segment start.

**D5. Idle abandonment applies to `open` sessions only, and activity is a state change.** An `open` session whose chat died is the "11 of 15 left open" case. Activity is a recorded change to the attempt state of the change (the attempt `updatedAt`, written by each transition, reopen, abandon, and retry-cap write), with the start of the current segment as a floor so a new or resumed session is never idle at once. A `run` call is not activity. This is the definition Jason proposed, and it matches the existing `unchanged-state` idea that no state change means nothing happened.

Alternatives considered:
- *Session `lastObservedAt`.* It changes when a request is emitted or a session is opened or closed. A long step then looks idle even when it ends in a state write, so healthy work could be abandoned. Rejected.
- *`lastObservedAt` or attempt updates, whichever is later (the first draft).* It is nearly the same as a state change, plus request emission and session writes. The extra term counts an emitted request as activity and adds no signal for a dead chat. Dropped for the simpler rule.
- *Any control event or ledger line for the change.* It covers approvals, verify, and red records too. It needs a ledger scan, and `run` itself writes ledger lines (`run-needs-agent`), so a looping `run` would keep the session alive. Rejected.
- *Git or file activity (HEAD or mtimes).* It is the only option that sees a long step with no factory write. It costs a filesystem scan per `run`, depends on git, and counts unrelated edits. Rejected, because it is not needed (see below).
- *A heartbeat written during a step.* The step has no hook for one, and it would add ceremony to every role. Rejected.

Why a state change is enough. The check runs only at a `run` call, and a healthy step ends with a state write before the agent calls `run`, so a long silent step is not abandoned. The remaining cases are a step that ended without a state write for longer than the idle period, or a long wait at `human-gate`. Wrongly abandoning there costs one extra session file, an `abandoned` record, and a successor that carries every counter. It loses no work. A stuck loop that writes no state ends with `unchanged-state`. A stuck loop that does write state (for example reject and reopen) is never idle, and is bounded by `retry-cap`, `max-failures`, and `max-agent-steps`, which are the controls meant for it. A paused session is deliberately dormant and resumes in place at any age.

**D6. The successor copies the abandoned session, except the request fingerprint.** A successor with new run id, `startedAt`, and `segmentStartedAt` keeps the counters, budgets, cleared stops, and baselines. This keeps the counted-tasks and counted-failures arithmetic correct. It records `resumedFrom` and `openedBy: resume`, writes its own `run-session-opened` ledger line, and appends `run.abandoned`. The old file is marked first. If the process dies between the two writes, the latest session is `abandoned` with no successor, and the next `run` opens the successor (a tested scenario). Alternative: reopen the old file in place. Rejected because the old file is the evidence that the session was abandoned.

**D12. A resume clears the request fingerprint.** The `unchanged-state` check stops a run when the next request equals the last one and no state changed. After a chat dies before acting on a request, that is exactly the state a resume finds, so carrying the fingerprint would resume into `unchanged-state`, which needs a state change that only the skipped step can make. The session fingerprint is therefore cleared on pause resume, legacy `wall-clock` resume, and successor creation, so the first request is emitted again. The checkpoint keeps the old fingerprint, and the run compares it to the live state to report drift. Stuck detection still applies within a segment, and repeated resumes of one request are bounded by `max-agent-steps`, which is a lifetime budget. Alternative: keep the fingerprint and treat `unchanged-state` after a resume as a pause. Rejected because it would never make progress.

**D7. The cap counts only sessions without `openedBy: resume`.** Today it counts files. A file without the field counts as before, so existing sessions keep their weight and no migration is needed. A paused-session resume opens no file. Only abandonment creates a file, and it is marked as a resume.

**D8. The lease already covers `run`. The change makes the resume decision part of the leased region.** Everything that reads the latest session and decides to resume, abandon, or open runs inside the lease that `run.mjs` takes (`withWriterLease`). The delta states this as a requirement and tests it with two concurrent commands. Under `local`, linked worktrees share one lease and so serialize. That is correct because they share one set of sessions.

**D9. Resume follows live state.** The queue and attempts decide the next request, as they do today on any re-entry. The checkpoint is read for drift reporting and for the resume message only. This keeps a stale or missing checkpoint (a fresh clone with a `local` store) harmless.

**D10. Events carry codes only.** `run.paused`, `run.resumed`, and `run.abandoned` mirror `run.new-run` and `run.stop-cleared`. They record no authority decision, so they get no gate in `EVENT_GATES`. Reflection's new-run counting reads only `run.new-run` and is unaffected.

**D11. Idle default of 2 hours (confirmed in review).** It is shorter than the 4-hour wall-clock budget. The range is bounded, like `run.maxNewRuns`.

## Risks / Trade-offs

- **Unbounded wall time.** With no resume cap (confirmed in review), wall time per session is bounded only by the other budgets. Mitigation: the lifetime budgets and the existing `max-agent-steps` stop. A later change can add a lifetime time budget if needed.
- **False abandonment.** With activity defined as a state change, a wait with no attempt state change longer than the idle period is split, for example a long wait at `human-gate`. The successor carries every counter, so the cost is one extra session file and an `abandoned` record, not lost work. Polling `run` more than once per idle period at a gate creates one successor per poll.
- **Re-emitted request.** Each resume can emit the pending request again (D12). A stuck request resumed repeatedly is bounded by `max-agent-steps`.
- **Stale checkpoint after a clone.** Covered by D9.
- **Cross-machine resume is not provided.** A `local` store stays on one clone. B2 from #67 is the route if that is needed, and this change does not block it because the checkpoint is plain session data.
- **Readers of session status.** Code that assumes only `open` or `closed` must be checked: `validateRunSession`, the read model, insights, and the board. The task list names each.
- **Skill text drift.** The skill and adapter copies name stop reasons and are guarded by tests and a generated-copy check. Both must change together.
