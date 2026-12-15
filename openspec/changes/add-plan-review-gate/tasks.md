# Tasks

## 1. Tier configuration for planReview

- [ ] 1.1 Add optional boolean `planReview` to `.factory/tiers.json` parsing/validation in `src/lib/risk-tiers.mjs` and set defaults (`T0: false`, `T1`–`T3: true`) in `templates/factory/tiers.json` and `idefactory doctor`. Verify with unit tests covering default resolution, explicit overrides, missing `tiers.json`, and non-boolean `planReview` rejection in `doctor`.

## 2. Plan approval digest, persistence, and staleness

- [ ] 2.1 Create `src/lib/plan-review.mjs` to compute canonical SHA-256 digests and section/task snapshots for `value-brief.md` (when present) and `tasks.md`, persist approvals to `.factory/approvals/plans/<change>.json`, append to `.factory/decisions.md`, emit `plan.approved`, and evaluate staleness with a human-readable summary of changed brief sections and task ids. Verify with unit tests covering approval creation (with and without `value-brief.md`), re-approval, brief edits, task edits, and self-approval/policy-v2 principal enforcement.

## 3. CLI command, blocked states, and help

- [ ] 3.1 Wire `idefactory plan approve <change>` into `src/lib/run.mjs`, `src/lib/writer-lease.mjs`, `src/lib/command-help.mjs`, and `src/lib/blocked-states.mjs` / `src/lib/failure-catalog.mjs` (`plan-approval-missing`, `plan-approval-stale`), and update `templates/factory/governance.md` and `factory-plan`/`factory-governance` skill guidance. Verify with CLI tests for `plan approve`, `help plan approve`, `--json` output, and policy-v2 principal checks.

## 4. Gate enforcement in sync-tasks and next

- [ ] 4.1 Enforce the plan review gate in `syncTasks` (`src/lib/queue.mjs`) before creating work items so unapproved or stale non-`T0` changes exit non-zero without writing `.factory/work/` items and name `idefactory plan approve <change>`, while `T0` changes sync without approval. Verify with CLI tests covering unapproved refusal, stale-plan refusal with change summary, approved sync, and `T0` bypass.
- [ ] 4.2 Enforce stale plan approval checks in `idefactory next` (`src/lib/queue.mjs`) so editing `value-brief.md` or `tasks.md` after approval stops `next` from handing out new items from that change, reports what changed, and names `idefactory plan approve <change>`. Verify with CLI tests covering brief edits after approval, task edits after approval, and resuming after re-approval.
