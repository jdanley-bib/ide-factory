# Proposal

## Why

Today, humans approve execution tokens (`accept`, `complete`, `deploy`, `code-review`), not plans or product outcomes (`governance.md` rule 3). `idefactory sync-tasks` creates `.factory/work/` items from whatever `tasks.md` contains without verifying that a human Product Owner reviewed and approved the value brief and vertical slices. Now that the Product Owner role and `value-brief.md` (`add-product-owner-role`, #81), vertical slicing (`slice-work-vertically`, #89), and risk tiers T0–T3 (`add-risk-tier-model`, #82) are in place, the factory can put a human plan review gate directly in front of work-item creation so humans steer scope and value before agents begin building.

## What Changes

- Add `idefactory plan approve <change>` to record a scoped human plan approval bound to a SHA-256 digest of the change's `value-brief.md` (when present) and `tasks.md`, storing the approval record under `.factory/` and appending an entry to `.factory/decisions.md`.
- Add per-tier plan-gate configuration in `.factory/tiers.json` (`planReview`: boolean, default `false` for `T0` and `true` for `T1`, `T2`, `T3`), with a global default off when `.factory/tiers.json` is absent or when a tier explicitly sets `planReview: false`.
- Gate `idefactory sync-tasks <change>` so that when the effective plan review gate is enabled for the change and no valid plan approval matches the current brief and tasks digest, `sync-tasks` refuses to create work items, exits non-zero with a classified blocked error, and names the exact `idefactory plan approve <change>` command.
- Detect stale plan approvals when `value-brief.md` or `tasks.md` changes after approval: report which artifact(s) changed (`value-brief.md`, `tasks.md`, or both, plus a concise summary of what changed), mark the approval stale, and cause `idefactory next` (and `sync-tasks`) to stop handing out new work items for that change until the updated plan is re-approved.
- Enforce human-governance rules on `idefactory plan approve`: require `--approver` (rejecting self-approval by the PO agent identity if recorded), support `--principal-provider` and `--principal-subject` under governance policy version 2, and document the command in CLI help and governance guidance.

## Capabilities

### New Capabilities

- `plan-review-gate`: Human plan approval (`idefactory plan approve <change>`) bound to the `value-brief.md` and `tasks.md` digest, per-tier gate configuration (off for `T0`), staleness detection with change summary, and `next` queue gating when an approval becomes stale.

### Modified Capabilities

- `spec-to-backlog`: Gate `sync-tasks` behind the plan review gate when enabled for the change's tier, refusing to create work items for an unapproved or stale plan and naming the approval command.
- `human-governance`: Extend governance CLI help, `doctor` validation of tier `planReview` configuration, and policy-version-2 verified-principal enforcement to cover `idefactory plan approve`.

## Outcome and cost

- **Gate added**: A human plan review gate (`idefactory plan approve <change>`) before `sync-tasks` creates work items and before `next` hands out new items from a change whose plan changed after approval. Configurable per tier in `.factory/tiers.json` (`false` for `T0`, `true` for `T1`–`T3`).
- **Observed friction / outcome served**: Humans currently approve low-level execution tokens (`accept`, `complete`, `deploy`) rather than plans or outcomes, so agents can turn an unreviewed `tasks.md` or unapproved `value-brief.md` into queued work items. Binding work-item creation to a human-approved brief and slice digest ensures human steering happens at planning time where scope changes are cheapest.
- **Cost added**: One human CLI invocation (`idefactory plan approve <change>`) per non-`T0` change before `sync-tasks` (and once more only if `value-brief.md` or `tasks.md` is edited after approval), plus a local SHA-256 digest comparison on `sync-tasks` and `next`. Zero extra model turns, zero external network calls, and zero overhead for `T0` changes.

## Out of scope

- Post-implementation Product Owner acceptance of completed slices (covered by `add-po-acceptance-gate`).
- Changing `/factory-intake` brief authoring or vertical slicing heuristics (covered by `add-product-owner-role` and `slice-work-vertically`).
- Aborting or rolling back an attempt that is already in-flight when `value-brief.md` or `tasks.md` is edited (in-flight items continue to follow `reconcile-changed-tasks`; the stale plan gate stops `next` from handing out *new* items until re-approved).

## Impact

- New module `src/lib/plan-review.mjs` (digest computation, change summary diff, plan approval persistence, staleness evaluation, and tier gate resolution).
- `src/lib/queue.mjs`: Check plan review gate in `syncTasks` before creating work items and in `next` (`buildPacket` / queue selection) before handing out new items from a change with a stale approval.
- `src/lib/risk-tiers.mjs` and `templates/factory/tiers.json`: Support optional boolean `planReview` per tier (default `false` for `T0`, `true` for `T1`–`T3`) and validate it in `doctor`.
- `src/lib/run.mjs`, `src/lib/command-help.mjs`, `src/lib/writer-lease.mjs`, `src/lib/blocked-states.mjs`: Wire `idefactory plan approve <change>` CLI subcommand, help text, writer-lease classification, and blocked-state reporting.
- `src/lib/govern.mjs` / `templates/factory/governance.md` / skills (`factory-plan`, `factory-governance`): Document the plan review gate and enforce policy-v2 principal verification on `plan approve`.
- Unit and CLI tests covering `plan approve`, `sync-tasks` gating, `next` stale-approval blocking, T0 bypass, and `doctor` validation.
