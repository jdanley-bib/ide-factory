# Change: Add a self-recovery ladder before any human is asked

## Why
When a step gets stuck (`loop-detected` or `unchanged-state`), `src/lib/blocked-states.mjs` currently offers only `NEW_RUN_HUMAN` (a human-level stop). In the consumer repository `trader`, 94 blocked states were recorded, of which 61 had the implementing agent as the actor and only 7 needed a human. Giving agents a fixed, ordered ladder of self-recovery steps—recording each tried rung so none is repeated and skipping rungs that require authority the actor lacks—lets agents recover autonomously and reserves human stops for genuinely exhausted ladders, with full visibility into what was already tried.

## What Changes
- **Self-recovery ladder data in `src/lib/blocked-states.mjs`:** Define an ordered 5-rung recovery ladder for stuck stops (`loop-detected`, `unchanged-state`):
  1. `reread-spec-and-packet` — re-read the spec and work-item packet (`authority: agent`).
  2. `shrink-item` — propose splitting the work item into smaller tasks (`authority: agent`).
  3. `fresh-context-role` — spawn a fresh-context implementing role (`authority: agent`).
  4. `stronger-model-profile` — retry with a stronger `modelProfile` hint (`authority: agent`, hint only).
  5. `ask-reviewer-patch` — ask an independent reviewer for a concrete patch (`authority: independent`).
- **Per-rung attempt markers:** Persist tried rungs (e.g., on the attempt / run session recovery history via `idefactory recover try <rung>` or attempt metadata) so the same rung is never offered twice for the same stuck incident.
- **Authority filtering:** Rungs whose required authority (`agent` vs `independent`) exceeds the current actor's authority are omitted from the offered options.
- **Exhausted-ladder human stop:** Once all eligible rungs have been tried, the blocked-state report transitions to a `human`-level stop (`NEW_RUN_HUMAN`) whose output includes `rungsTried` (the ordered list of rung ids already attempted).

### Out of scope
- Choosing or switching models automatically (`modelProfile` remains a declarative hint for the host IDE/runner).
- The structured human question card (covered by `post-structured-escalation-question`).

## Outcome and cost
No new gate, check, or lockout is added. Existing human stops (`NEW_RUN_HUMAN`) are preserved as the final rung once the agent-level ladder is exhausted; the only added state is a small per-incident `rungsTried` marker list.

## Capabilities

### Modified Capabilities
- `blocked-states`: Define the 5-rung self-recovery ladder as data in the blocked-state table, filter offered rungs by actor authority and prior `rungsTried`, and include `rungsTried` on the final human-level stop.
- `evidence-recovery`: Record per-rung recovery attempt markers alongside existing attempt recovery metadata without mutating prior verification or review evidence.

## Impact
- `src/lib/blocked-states.mjs`: Add `SELF_RECOVERY_LADDER` data, rung option selection by `rungsTried` and actor authority, and `rungsTried` in the blocked-state report.
- `src/lib/attempt.mjs` / `src/lib/run-session.mjs`: Store and read per-incident `recoveryRungsTried` markers (schema-version-1 compatible).
- `src/lib/run.mjs`, `src/lib/writer-lease.mjs`, `src/lib/command-help.mjs`: Optional CLI helper to record a tried rung (or record via recovery transition) under writer lease.
- `test/blocked-states.test.mjs` / `test/self-recovery-ladder.test.mjs`: Unit and CLI tests covering ladder ordering, non-repetition, authority filtering, and exhausted-ladder human stop.
