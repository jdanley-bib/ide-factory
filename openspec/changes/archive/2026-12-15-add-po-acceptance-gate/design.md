# Design: Add a PO acceptance gate that judges the demo against the brief

## Context

See `proposal.md` for motivation. Current state this builds on:

- Completion (`src/lib/complete.mjs`) requires an `accepted` attempt, passing required checks bound to a clean HEAD, distinct implementer/reviewer identities, and the tier completion gates from `src/lib/risk-gates.mjs`, all before the finalization journal is persisted (`src/lib/finalization-recovery.mjs`). Reviewer acceptance (`attempt accept`, `src/lib/attempt.mjs`) records `outcome: met|partly|not met` against the slice, but nothing records a Product Owner judgment of the demo or a human PO acceptance of the outcome.
- `add-demo-evidence` (#95, merged) records a demo per attempt under `attempt.evidence.demo` with read-only `demo status` (`valid|stale|missing`), and explicitly makes no acceptance judgment and blocks nothing. It is the input this gate judges.
- `add-plan-review-gate` (#94, merged) is the precedent for a per-tier boolean gate (`planReview` in `.factory/tiers.json`, resolved by `resolveTierPlanReview`, default `false` T0 / `true` T1–T3, disabled when `tiers.json` is absent, validated by `doctor`) and for a digest-bound human record kept outside the `idefactory approve` action table (`idefactory plan approve`).
- `add-risk-tier-model` (#82, merged) resolves each work item's effective tier; this gate consumes that tier and adds no tier of its own.

## Goals / Non-Goals

**Goals:**

- Record the PO agent's verdict (`ACCEPT`, `ACCEPT_WITH_FOLLOWUP`, `REJECT_OUTCOME`) on the attempt, bound to the exact demo record and slice outcome/criteria judged, and the human PO's acceptance bound to that verdict.
- Refuse `complete` for gated tiers until both records exist and are current, refusing before any finalization journal or target write.
- Return `REJECT_OUTCOME` work to the implementer with the unmet criteria attached, and draft the follow-up slice for `ACCEPT_WITH_FOLLOWUP`.

**Non-Goals:**

- Judging the demo inside the CLI: `accept-outcome` records a judgment a PO agent (or human acting as one) already made by reading the demo; the CLI verifies binding and identity, not demo content.
- Executing demos, recording demo evidence, or changing `demo status` validity rules (except the scoped follow-up-append handling in Decision 6).
- Creating follow-up work items or `tasks.md` entries, and any post-release outcome checking.

## Decisions

### 1. New `src/lib/po-acceptance.mjs`; records on the attempt, append-only

`recordOutcomeVerdict(project, attemptId, { verdict, by, note, unmet, followUp })`, `recordHumanAcceptance(project, attemptId, { by, note, principal })`, and `evaluateOutcomeGate(project, item, attempt)` (returns allowed/refused with a classified code and the resolving command). Records append to `attempt.evidence.poAcceptance[]` and `attempt.evidence.humanAcceptance[]`, mirroring `evidence.demo` and red histories: readers use the latest PO verdict, and a human acceptance counts only when its `verdictDigest` (`sha256:` over the canonical JSON of that verdict record, the `digestOf` pattern from `src/lib/attempt-reopen.mjs`) equals the latest verdict's digest. A later verdict therefore supersedes an earlier human acceptance without deleting it.

- **Alternative considered**: storing verdicts beside approvals in `.factory/approvals/` like plan approvals. Rejected: the verdict is evidence about one attempt (like demo and review records), must be visible in attempt/work packets and scrap collection, and must survive with the attempt file; approvals storage is for scoped human tokens.

### 2. Two new top-level commands, distinct from `attempt accept` and `approve`

`idefactory accept-outcome <attemptId> --verdict ... --by <po-id> [--note ...] [--unmet ...]... [--follow-up ...]` records the PO agent's judgment; `idefactory accept <attemptId> --by <human-id> [--note ...] [--principal-provider ...] [--principal-subject ...]` records the human PO's acceptance. Both are mutating (writer lease, HALT check) with help in `src/lib/command-help.mjs`, authority gates in `src/lib/authority.mjs` (`accept-outcome`: independent/identity, a role other than the implementer; `accept`: human/identity with policy-v2 principal), and failure-catalog codes (e.g. `outcome-demo-missing`, `outcome-unmet-required`).

- **Alternative considered**: reusing `idefactory approve --action outcome-accept`. Rejected: the `approve` action table is task-and-revision scoped and its consistency is pinned across five texts by test; the issue names dedicated commands, and `plan approve` already set the precedent of keeping a digest-bound human record on its own command.
- **Naming risk**: `idefactory accept` sits next to `idefactory attempt accept` (the reviewer verdict). Help text for both must state the difference (reviewer vs human PO outcome acceptance); see Open Questions.

### 3. Verdict requires an `accepted` attempt and a `valid` demo; binding is CLI-derived

`accept-outcome` refuses unless the attempt is `accepted` and `demo status` for the attempt reports `valid` (reusing `src/lib/demo-evidence.mjs` status logic, including its fail-closed git checks). The verdict record derives its binding itself — latest demo record's canonical digest and `sourceRevision`, plus the work item's slice outcome text and `acceptanceCriteria` snapshot — matching how `demo record` derives digests rather than accepting caller-supplied ones. `--by` must differ from `implementerId`.

- **Alternative considered**: allowing the verdict while the attempt is `awaiting-review` (PO judges before the reviewer accepts). Rejected as the default: `complete` already requires `accepted`, a `REJECT_OUTCOME` must be able to move the attempt (Decision 4), and judging after reviewer acceptance keeps one ordered pipeline: implement → verify → review → PO outcome → human PO → complete.

### 4. `REJECT_OUTCOME` rejects the attempt; the next attempt carries the unmet criteria

Recording `REJECT_OUTCOME` moves the attempt `accepted -> rejected` (a new edge in `src/lib/attempt.mjs` usable only through `accept-outcome`, not generic `attempt transition`), with the unmet criteria on the verdict record. `src/lib/queue.mjs`'s packet builder gains a prior-outcome-rejections block beside `priorRejectionBlock`, listing those criteria for the implementer of the next attempt.

- **Alternative considered**: reopening the same attempt to `implementing`/`awaiting-review` (the `attempt-reopen.mjs` pattern). Rejected as the default: `rejected` is terminal today, prior rejections already reach the next implementer through the packet, and a fresh attempt keeps each demo/verdict chain bound to one source revision — but this is Open Question 3.

### 5. Per-tier `outcomeAcceptance` boolean, mirroring `planReview`

`resolveTierOutcomeAcceptance(tierId, entry)` in `src/lib/risk-tiers.mjs` follows `resolveTierPlanReview`: explicit boolean wins, otherwise `false` for `T0` and `true` for `T1`–`T3`; the gate is disabled entirely when `.factory/tiers.json` is absent. Templates (`templates/factory/tiers.json`) scaffold the field; `doctor` rejects a non-boolean value naming the file and tier. Recording verdicts/human acceptances is allowed even when the gate is disabled (T0, no tiers file) — only `complete`'s requirement is gated.

### 6. `ACCEPT_WITH_FOLLOWUP` appends a marked draft slice to `value-brief.md` in the same command

The command validates the brief exists, computes the current brief digest (pre-append snapshot), appends a marked block under the brief's Slices section (marker carries change, task, attempt id, and the follow-up digest; content is the `--follow-up` text plus any `--unmet` criteria), then appends the verdict record holding the pre-append digest and block digest. No `tasks.md` or `.factory/work/` write occurs, so nothing is queued until a human later slices the follow-up in through the normal intake/plan flow (the brief edit also makes any plan approval stale under `add-plan-review-gate`, which is the desired re-review point).

Staleness handling: the outcome gate's demo check treats the brief as unchanged when its current content equals the snapshot or snapshot-plus-marked-block, so the append does not by itself stale the verdict that caused it. The same scoped exemption must apply wherever `complete` judges check/demo validity for that brief path, or the append would stale the very evidence being completed — see Open Questions.

- **Alternative considered**: deferring the brief append into `complete`'s finalization journal as a journaled target. Cleaner for worktree cleanliness, but then a verdict whose attempt never completes leaves no draft in the brief, and the issue's observable criterion reads as append-at-verdict; held as Open Question 6.

### 7. Gate evaluation sits in `complete` before journaling

`completeWorkItem` (`src/lib/complete.mjs`) evaluates `evaluateOutcomeGate` with the existing tier gates, before `runJournaledFinalization`. A refusal is a classified blocked error naming the resolving command (`accept-outcome` when the PO verdict is missing/stale/rejected, `accept` when only the human acceptance is missing), matching the `approval-missing`/`plan-approval-*` blocked-state pattern, and writes no journal and no target. On the resume path (a journal already exists for the attempt), the gate is not re-evaluated: the journal was only created after the gate passed, and frozen journal bytes stay authoritative (Open Question 7).

## Risks / Trade-offs

- **[Risk] The follow-up brief append dirties the worktree / stales demo and check validity** → Mitigation: Decision 6's snapshot-plus-marked-block exemption, scoped to that one brief path and block; tests must cover complete-after-append. If the exemption proves too invasive, fall back to the journal-target alternative.
- **[Risk] Existing in-flight T1+ attempts in projects with `tiers.json` suddenly cannot complete** → Mitigation: this is the gate working as intended; rollback is per-tier (`"outcomeAcceptance": false`) with no data migration, and verdict records are ignored while the gate is disabled.
- **[Risk] A PO verdict recorded, then demo/criteria change, loops re-judgment** → Mitigation: stale refusal names `demo record`/`demo status` and `accept-outcome` in order; staleness is digest comparison, not model judgment, so re-recording is mechanical.
- **[Risk] `idefactory accept` confused with `attempt accept`** → Mitigation: help text and the human-governance guidance state reviewer-accept vs human-PO-accept explicitly; if confusion is judged unacceptable, rename before implementation (Open Question 1).

## Migration Plan

No data migration: verdicts and human acceptances are new append-only `attempt.evidence` fields; older attempts without them read as missing (gate refuses only where enabled). Installs gain `outcomeAcceptance` in the scaffolded `tiers.json`; existing files default per Decision 5. Rollback: set `outcomeAcceptance: false` per tier (or remove `tiers.json`) — `complete` returns to today's criteria, records remain harmlessly on attempts.

## Open Questions

Resolved 2026-12-15: Jason directed implementation to proceed on the proposed defaults below, which is what the specs encode. (One implementation note: the outcome gate runs after the existing completion criteria and before journaling, so other refusal reasons keep their existing messages; and a post-journal attempt mutation conflicts with the frozen journal by the existing recovery rules, which is stronger than the not-re-evaluated default in question 7.)

1. **Command name for human acceptance**: keep the issue's literal `idefactory accept` despite `attempt accept` and `approve --action accept` already existing, or rename (e.g. `idefactory outcome accept <attemptId>`)? (Proposed default: keep `idefactory accept` as specified, with disambiguating help.)
2. **Verdict stage**: verdict only on an `accepted` attempt (specified), or also while `awaiting-review` so the PO can judge in parallel with review? (Proposed default: `accepted` only.)
3. **REJECT_OUTCOME return path**: terminal `rejected` plus prior-outcome block in the next packet (specified), or reopen the same attempt back toward the implementer? (Proposed default: `rejected`, mirroring review rejection.)
4. **Tier defaults**: `outcomeAcceptance` default `true` for T1–T3 when `tiers.json` exists but omits the field, and gate fully disabled when `tiers.json` is absent (specified, following `planReview`) — or should absence of the file still gate T1+ items? (Proposed default: `planReview` precedent.)
5. **Demo requirement**: `accept-outcome` always requires a `valid` demo (specified), even for T0 items where the gate is off — or should recording be allowed without one when the gate is disabled? (Proposed default: always required; a verdict without a demo judges nothing.)
6. **Follow-up append timing**: append to `value-brief.md` at verdict time with the scoped snapshot exemption (specified), or append as a `complete` journal target so the brief only changes once completion is certain? (Proposed default: at verdict time, per the issue's acceptance criterion.)
7. **Resume after journal**: outcome gate evaluated only before journal creation and not re-evaluated on resume (specified) — or should a superseding `REJECT_OUTCOME` issued after journaling still stop a resumed completion? (Proposed default: not re-evaluated; the frozen journal is authoritative, and a post-journal rejection is recorded for the next attempt's packet instead.)
