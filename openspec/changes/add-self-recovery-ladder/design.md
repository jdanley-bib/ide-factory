# Design: Add a self-recovery ladder before any human is asked

## Context
- `src/lib/blocked-states.mjs` defines `BLOCKED_STATES`, `option(...)`, and `buildBlockedReport(ctx)` for every stop reason. Currently `loop-detected` offers `[NEW_RUN_HUMAN]` and `unchanged-state` offers `[show-status, NEW_RUN_HUMAN]`.
- `src/lib/run-session.mjs` already persists schema-version-1 session metadata (`stepFingerprints`, `checkpoint`, `stopReason`) and `src/lib/attempt.mjs` persists attempt records without mutating evidence.
- `governance.md` rule 2 forbids launching models from the CLI; therefore `stronger-model-profile` MUST only emit a `modelProfile` hint in the blocked-state report / command guidance.

## Decisions

### 1. Ladder definition as data in `src/lib/blocked-states.mjs`
Export `SELF_RECOVERY_LADDER` as a frozen array of 5 rung descriptors:
1. `{ id: 'reread-spec-and-packet', authority: 'agent', command: 'idefactory packet <change> <task>', hint: null }`
2. `{ id: 'shrink-item', authority: 'agent', command: 'idefactory sync-tasks --plan', hint: 'propose-split' }`
3. `{ id: 'fresh-context-role', authority: 'agent', command: 'idefactory attempt abandon <attemptId> --reason "fresh-context-role"', hint: 'fresh-context' }`
4. `{ id: 'stronger-model-profile', authority: 'agent', command: 'idefactory run --change <change>', modelProfile: 'stronger' }`
5. `{ id: 'ask-reviewer-patch', authority: 'independent', command: 'idefactory attempt review <attemptId> --verdict changes-requested', hint: 'concrete-patch' }`

### 2. Per-rung attempt markers
- Store `recoveryRungsTried: string[]` on the active run session (keyed by work item id or attempt id) so markers survive process re-entry and reset when a new work item or non-stuck progress occurs.
- Never mutate existing verification, red, or review evidence on the attempt.
- A rung present in `recoveryRungsTried` is never offered again for that stuck incident.

### 3. Authority filtering
- `buildBlockedReport(ctx)` accepts `actorAuthority` (default `'agent'`; `'independent'` when called by a reviewing/independent role; `'human'` for a person).
- An actor with `'agent'` authority sees only `'agent'` rungs (`ask-reviewer-patch` is skipped). An `'independent'` actor can see `'independent'` rungs.
- When no untried eligible rung remains, `buildBlockedReport` falls back to `NEW_RUN_HUMAN` (`actor: 'human'`) and attaches `rungsTried: [...tried]` on the report.

### 4. Recording a tried rung
- Provide a small mutating CLI command (e.g. `idefactory attempt recover <attemptId> --rung <id>`) or record automatically when a recovery command runs, so the marker is explicit, auditable, and works under the writer lease.

## Risks / Trade-offs
- **Infinite recovery loops:** Prevented because `SELF_RECOVERY_LADDER` is finite (5 rungs) and each rung id can be tried at most once per stuck incident.
- **Authority escalation:** Prevented because rungs requiring `independent` authority are never offered to an `agent` actor.

## Open Questions

1. **Triggering stop reasons:** Confirm applying the ladder to `loop-detected` and `unchanged-state` (and not to hard stops like `human-gate`, `lockout`, `max-tokens`, `max-cost`, or `new-run-cap`).
2. **Marker storage location:** Confirm storing `recoveryRungsTried` per work item on the active run session (`.factory/orchestration/runs/<runId>.json`, schemaVersion 1) rather than mutating the attempt JSON file, so attempt evidence stays untouched and markers reset cleanly on a new run or next work item.
3. **Recording mechanism:** Confirm adding `idefactory attempt recover <attemptId> --rung <rungId>` (mutating, under writer lease) to record a tried rung, plus automatic clearing when the work item advances.
4. **`modelProfile` hint value:** Confirm using a generic string hint (`modelProfile: "stronger"`) on rung 4 rather than hard-coding vendor model names.
