# Design: add-plan-review-gate

## Context

`idefactory` currently enforces human approvals on execution-time actions (`accept`, `complete`, `code-review`, `publish`, `deploy`, `spend`, `account`) and triage decisions (`triage approve`), but `sync-tasks` turns any `tasks.md` into `.factory/work/` items without checking whether a human reviewed the value brief and vertical slices. With `add-product-owner-role` (#81), `slice-work-vertically` (#89), and `add-risk-tier-model` (#82) now in place, each change can carry `value-brief.md`, sliced `tasks.md`, and tier configuration in `.factory/tiers.json`.

## Goals / Non-Goals

- **Goals**:
  - Provide `idefactory plan approve <change>` to record a human approval bound to a deterministic digest of `value-brief.md` (if present) and `tasks.md`.
  - Gate `sync-tasks` so unapproved or stale plans cannot create `.factory/work/` items when the gate is enabled for the change's tier.
  - Gate `next` so a change whose plan became stale after approval cannot hand out new work items until re-approved, while reporting what changed.
  - Make the gate configurable per tier in `.factory/tiers.json` (default `false` for `T0`, `true` for `T1`–`T3`; disabled when `.factory/tiers.json` is absent).
  - Reuse existing human-governance primitives (`assertIdentity`, policy-v2 principal verification, `decisions.md` append, `BlockedError` / human-level stop reporting, writer lease).

- **Non-Goals**:
  - Post-implementation PO acceptance (separate change: `add-po-acceptance-gate`).
  - Modifying how `reconcile-changed-tasks` handles already-started/in-flight attempts.
  - Adding `plan` to `APPROVAL_ACTIONS` in `src/lib/approval-actions.mjs` (plan approval is change-and-digest scoped like `triage approve`, not task-and-revision or external-effect scoped; keeping it on `idefactory plan approve <change>` avoids breaking `idefactory approve`'s strict action table and task/target binding).

## Decisions

### 1. Plan approval storage and digest format
- **Path**: `.factory/approvals/plans/<change>.json` (keeping plan approvals under `.factory/approvals/` alongside existing approval files, separated cleanly from per-task `idefactory approve` records).
- **Digest calculation**:
  - Read `openspec/changes/<change>/tasks.md` (required; normalized line endings `\r\n` → `\n`). Compute `tasksDigest = "sha256:" + sha256(tasksText)`.
  - Read `openspec/changes/<change>/value-brief.md` if it exists (normalized line endings). Compute `valueBriefDigest = exists ? "sha256:" + sha256(briefText) : null`.
  - Combined `planDigest = "sha256:" + sha256(JSON.stringify({ valueBriefDigest, tasksDigest }))`.
  - Also store lightweight snapshot metadata (`taskIds` + normalized task titles, and `briefHeadings` / section digests) inside the approval record so that when a digest mismatches later, the factory can deterministically report *what changed* (e.g., `value-brief.md: changed sections [Outcome metric, Slices]`; `tasks.md: added [2.1], modified [1.2], removed [1.3]`) without requiring git history.

### 2. Tier configuration and change-level gate resolution
- Add optional boolean `planReview` to each tier entry in `.factory/tiers.json`.
  - Default in `templates/factory/tiers.json`: `T0: false`, `T1: true`, `T2: true`, `T3: true`.
  - When a tier entry in an existing `.factory/tiers.json` omits `planReview`, default to `false` for `T0` and `true` for `T1`–`T3` (matching `resolveTierReview` pattern in `src/lib/risk-tiers.mjs`).
  - When `.factory/tiers.json` does not exist in a project, the plan review gate is disabled (`enabled: false`) so legacy projects without tiers are not broken.
- To determine whether the gate is enabled for `<change>` before work items exist (during `sync-tasks`), resolve each open task's effective tier using the existing `resolveEffectiveTier` / brief slice `riskTier` / classifier logic:
  - If any open task resolves to a tier with `planReview: true`, the gate is enabled for `<change>`.
  - If every open task resolves to a tier with `planReview: false` (e.g., all `T0`), the gate is disabled.

### 3. Blocked state and CLI integration
- Introduce classified human-level blocked codes (`plan-approval-missing` and `plan-approval-stale`) in `src/lib/blocked-states.mjs` / `src/lib/failure-catalog.mjs` with resolving command `idefactory plan approve <change> --approver <id> --note "<why>"`.
- In `syncTasks` (`src/lib/queue.mjs`), check the plan review gate *before* writing any `.factory/work/` item. (`sync-tasks --plan` remains read-only and may include plan-approval status in its preview output.)
- In `next` (`buildPacket` / queue selection in `src/lib/queue.mjs`), before returning a not-yet-started work item (`status: "ready"` with no active attempt), check whether its change's plan review gate is enabled and whether the stored approval is missing or stale:
  - If `next` was invoked for a specific `<change>`, throw a human-level `BlockedError` (`plan-approval-stale` / `plan-approval-missing`) naming what changed and the `idefactory plan approve <change>` command.
  - If `next` scans across all changes, do not hand out new items from a stale/unapproved change; if no other ready item is available, surface the blocked error for the stale change.

### 4. Human identity and policy version 2
- Follow `triageApprove` (`src/lib/triage.mjs`):
  - Validate `--approver` with `assertIdentity(approver, '--approver')`.
  - Refuse `--approver product-owner` (case-insensitive) or any identity matching a recorded PO drafter identity on the brief with `identity-conflict`.
  - Under governance policy version 2, require `--principal-provider` and `--principal-subject` verified via the configured principal verifier, and require `principal.subject === approver`.
  - Append a decision line to `.factory/decisions.md` and emit a `plan.approved` event to the factory event log.

## Risks / Trade-offs

- **Existing projects upgrading**: Projects that already have `.factory/tiers.json` will have `planReview` default to `true` for `T1`–`T3` (and `false` for `T0`). This is the intended behavior of the gate, and any project can opt out per tier by setting `"planReview": false` in `.factory/tiers.json`. Projects without `.factory/tiers.json` remain unaffected.
- **Snapshot diff granularity**: Storing section digests for `value-brief.md` and task-id/title hashes for `tasks.md` in `.factory/approvals/plans/<change>.json` keeps approval files small and avoids storing sensitive prose while still giving a clear, deterministic summary of what changed when an approval becomes stale.

## Open Questions

1. **Default for existing `.factory/tiers.json` files without `planReview`**: Should `T1`–`T3` default to `planReview: true` when `.factory/tiers.json` exists but omits `planReview` (fail-safe toward the new gate), or default to `false` until explicitly opted in? (Proposed default: `true` for `T1`–`T3`, `false` for `T0`, matching how `review` defaults work in `risk-tiers.mjs`.)
2. **`idefactory next` behavior across multiple changes when one change is stale**: When `next` is run without a `<change>` filter and Change A has a stale plan approval while Change B has a valid ready item, should `next` skip Change A and hand out Change B (with a warning about Change A), or stop immediately? (Proposed default: skip Change A with a warning and hand out Change B; stop with `plan-approval-stale` when `<change>` is specified or no other ready item exists.)
3. **Expiry on plan approvals**: Should `idefactory plan approve` be indefinite until `value-brief.md` or `tasks.md` changes (like `triage approve`), or require `--expiry <iso>` (like `idefactory approve`)? (Proposed default: digest-bound with no expiry, since any edit to the brief or tasks already invalidates it.)
