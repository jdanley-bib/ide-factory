# Proposal

## Why

A run is bound to its chat. When the chat ends, the session stops, and the 4-hour wall-clock budget (`run.defaultMaxWallClockMs`) is a closing stop that only `--new-run` clears. Each `--new-run` also spends the lifetime cap `run.maxNewRuns`.

Issue #68 reports what that did in practice:
- In the trader project, 12 of 30 run stops were `wall-clock`, and 13 new runs were opened by hand.
- The cap (default 3) was hit and raised to 15 so work could continue.
- In ide-factory's own runs, 11 of 15 sessions were left open and never closed.

A time budget is not a failure. The work is in a known state, and the next run only needs to pick it up. Today the only way to continue is a human decision that counts against a cap meant to bound runaway runs.

## What Changes

- A run writes a checkpoint into its session at every request it hands to an agent, and at a time-budget stop. The checkpoint names the change, work item, attempt and its state, the role of the last request, the last request fingerprint, the budgets used, and the branch and commit.
- A wall-clock stop becomes a `paused` session, not a closing stop. `idefactory run` (a fresh chat, a later day) continues the same session. `--new-run` is not needed and no cap is spent.
- The wall-clock budget applies to one working segment, measured from the latest start or resume. The other budgets (agent steps, completed tasks, tool failures) stay lifetime totals for the session, so a resumed run is still bounded.
- `idefactory run --resume` states the intent to continue. It refuses, and creates nothing, when there is nothing to resume. Plain `run` continues an open or paused session the same way.
- An open session with no activity for `run.idleAbandonAfterMs` (default 2 hours) is marked `abandoned` by the next `run`. Activity means a recorded change to the attempt state of the change. A `run` call that changes no state is not activity. Its file and checkpoint are kept. A successor session opens from that checkpoint, carries the counters, and needs no `--new-run`.
- The first request after a resume or abandonment is always emitted, even when it matches the last request before the pause. Otherwise a chat that died before acting on a request would resume straight into `unchanged-state`.
- Sessions opened by a resume do not count toward `run.maxNewRuns`. The number of resumes is recorded in the session and reported by `run`. Resumes are not capped.
- A resumed session takes the writer lease. Resume, abandonment, and the successor write happen only while the lease is held, so two chats resuming one checkpoint cannot both continue.
- Pause, resume, and abandonment each append one control event with codes only. A pause is not a blocked stop and is not counted as an autonomy intervention.
- The `factory-run` skill, its adapter copies, the README, and the rule templates name `paused` instead of `wall-clock` as the stop that a later `run` continues.

## Capabilities

### New Capabilities
- `run-checkpoints`: what a checkpoint holds and when it is written, where it is stored, how a paused or idle session resumes, how resumes are counted, and idle abandonment.

### Modified Capabilities
- `bounded-run-sessions`: the wall-clock budget pauses a session per segment, `paused` joins the stop reasons and exit codes, `wall-clock` leaves the sticky stops, the unchanged-state check starts fresh at each resume, the new-run cap counts only sessions opened by `--new-run`, and the skill re-entry text names `paused`.
- `writer-lease`: resume, abandonment, and the successor write are made while the lease is held.
- `factory-event-log`: pause, resume, and abandonment events carry codes only.

## Where the checkpoint is stored after #67

Issue #67 (`reduce-evidence-commit-churn`, merged) moved run state out of the tracked tree. Under `state.location: local` (the default for new projects), the run sessions in `orchestration/runs/`, the writer lease, the ledger, and the attempts live in `<git common dir>/idefactory/`. Under `project` they stay in `.factory/`. This affects the checkpoint in four ways:

1. **No new file or path.** The checkpoint is a field of the run session record. The session already lives where the project's run state lives, resolved by `factoryPath(project, 'orchestration', 'runs')`. A checkpoint written under `local` creates no tracked change and no commit churn. Under `project` it is covered by the existing run-state exemptions in `verification-evidence`.
2. **Shared across linked worktrees.** The local store is the git common directory, so a checkpoint written in one linked worktree is visible to a `run` in another. That is the intent here (a fresh chat may open in a different worktree), and it also means resumes from two worktrees contend on one lease.
3. **Not shared across clones or machines.** A checkpoint in the local store does not reach another clone or a cloud agent. Cross-machine resume needs a store that is shared, which is the deferred B2 option from #67, and it is out of scope here. A project that sets `state.location: project` and commits its run state gets cross-clone resume only through git, with no new guarantees.
4. **A checkpoint is a hint, not authority.** The store is not committed, so it can be stale or missing after a clone. A resume therefore takes the next request from the live queue and attempt state, and uses the checkpoint only to report drift. A missing checkpoint on an otherwise resumable session is not an error.

## Out of scope

- Scheduled or unattended runs and stuck-run detection (the watchdog, #87).
- Per-work-item budgets (#77).
- A shared or cloud checkpoint store, and any cross-clone resume (B2 from #67).
- A cap on the number of resumes. The agent-step, task, and failure budgets still bound a session.
- Changing which stops are sticky or condition stops, other than moving `wall-clock` out of the sticky set.

## Outcome and cost

This adds no gate, check, or lockout. It removes one: a wall-clock stop no longer needs `--new-run`, so it no longer spends the lifetime cap or waits for a human.

Cost: a resumed session can run for more than one wall-clock budget in total, bounded only by the other budgets. Idle abandonment can split a run when no attempt state change is recorded for the idle period, for example after a long wait at `human-gate`, and the successor then continues from the checkpoint. Each resume can re-emit one request, so repeated resumes of a stuck request are bounded only by `max-agent-steps`. Each request write also reads the branch and commit (two `git` calls). Existing `wall-clock` closed sessions are treated as pauses on resume.

## Impact

- Code: `src/lib/run-session.mjs`, `src/lib/orchestrate.mjs`, `src/lib/run.mjs`, `src/lib/command-help.mjs`, `src/lib/blocked-states.mjs`, `src/lib/event-log.mjs`, `src/lib/read-model.mjs`.
- Docs and templates: `README.md`, `templates/skills/factory-run/SKILL.md`, the rule templates for each adapter, and the generated adapter copies.
- Specs: `openspec/specs/bounded-run-sessions`, `writer-lease`, `factory-event-log`, and the new `run-checkpoints`.
- Builds on the archived `persist-bounded-run-sessions` and `clear-stale-run-stops`.
- Unblocks #77, #87, and #99.
