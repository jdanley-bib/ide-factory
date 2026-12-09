# Design: Scrap Change

## Context

See `proposal.md` for motivation and scope. In `ide-factory`, per-change state is split across:
1. Human-authored OpenSpec artifacts under `openspec/changes/<change>/`.
2. Run-state files routed through `factoryPath(project, ...)` in `src/lib/layout.mjs` — which live in `.factory/` when `state.location` is `project`, or in `<git-common-dir>/idefactory/` when `state.location` is `local`.
3. Project-worktree `.factory/` records (boards, triage, pull requests, pending MCP plans, methods, red exceptions/invalidations, reconciliations, approvals).
4. Append-only audit logs (`.factory/decisions.md`, `.factory/ledger.jsonl`, `.factory/observability/events.jsonl`, `.factory/agents/<role>/history.md`).

Three coupling points make ad-hoc manual deletion break or confuse a fresh restart:
- **Ledger session tripwire** (`src/lib/run-session.mjs` `unmatchedOpenRunIds`): `openOrResumeRunSession` inspects `.factory/ledger.jsonl` for `run-session-opened` lines matching `change` that lack a `run-session-closed` line and lack a session file on disk; if any exist, it fails closed with `invalid-session`.
- **Claim/triage/approval guards**: `board claim` reads `.factory/boards/<change>.json` (`priorState`, `claims`), `triage claim` / `sync-tasks` / `run` call `readTriageRecord` / `assertTriageAllowsImplement` on `.factory/triage/<change>.json`, and `authorizes` / `standingDecisions` scan `.factory/approvals/` and `.factory/work/reconciliations/` by `record.change`.
- **Retained local branch**: If `scrap` deletes metadata while keeping `factory/<change>` by default, a later `board claim`, `sync-tasks`, or `run` for the same `<change>` name could silently build on top of stale commits on `factory/<change>`.

## Goals / Non-Goals

**Goals:**
- Single, deterministic inventory builder (`inspectScrap(project, change)`) shared by `--dry-run` and mutating `scrapChange(project, change, options)` so preview and execution never diverge.
- Complete cleanup across both `state.location: "project"` and `state.location: "local"` via `factoryPath()`.
- Clean restart semantics: re-creating `openspec/changes/<change>/` and running `sync-tasks`, `run`, `board claim`, or `triage claim` behaves identically to a brand-new change (and refuses cleanly with `scrapped-branch-present` if a retained `factory/<change>` branch has not yet been deleted or renamed).
- Strict preservation of append-only logs, immutable approval originals, archived changes, project-wide lockouts, and other changes.
- Fail-closed guardrails (`human` authority, `--confirm`, `--by`, `--reason`, policy v2 principal verification, HALT refusal, writer lease).

**Non-Goals:**
- Remote tracker or forge mutations (closing PRs, resetting Azure DevOps work items, deleting remote branches).
- Automatic git reset/clean of application code or automatic resolution of reviewer lockouts.

## Decisions

### D1. Complete Per-Change State Inventory and Dual-Store Resolution

`inspectScrap(project, change)` scans every per-change store using `factoryPath()` for run-state and `path.join(project, '.factory', ...)` for worktree-scoped records:

| Category | Location | Match Rule | Action |
|---|---|---|---|
| OpenSpec change | `openspec/changes/<change>/` | Exact directory name (never `archive`) | Remove recursively |
| Work items | `factoryPath('work', 'items', '<change>--*.json')` | Filename prefix `${change}--` or `item.change === change` | Unlink + `refreshIndex()` |
| Pending renumber | `factoryPath('work', 'pending', '<change>.renumber.json')` | Exact filename | Unlink |
| Reconciliations | `.factory/work/reconciliations/*.json` | `record.change === change` | Unlink |
| Active change | `factoryPath('active-change.json')` | `active.change === change` | Unlink (preserve if another change) |
| Attempts | `factoryPath('attempts', '*.json')` | `attempt.change === change` (collect `attemptIds` set) | Unlink |
| Run sessions | `factoryPath('orchestration', 'runs', '*.json')` | `session.change === change` | Append `run-session-closed` to `ledger.jsonl`, then unlink |
| Unmatched ledger runs | `factoryPath('ledger.jsonl')` | `unmatchedOpenRunIds(project, change)` | Append `run-session-closed` (`reason: 'scrapped'`) |
| Finalization journals | `factoryPath('orchestration', 'finalizations', '*.json')` | `journal.change === change` or `attemptIds.has(journal.attemptId)` | Unlink |
| Blocked records | `factoryPath('blocked', '<change>--*.json')` | Filename prefix `${change}--` or `record.change === change` | Emit `blocked.resolved` (`resolution: 'scrapped'`), unlink |
| Board record | `.factory/boards/<change>.json` | Exact filename | Extract work item URL/ID warning, unlink |
| Triage record | `.factory/triage/<change>.json` | Exact filename | Extract work item URL/ID warning, unlink |
| Pull request record | `.factory/pull-requests/<change>.json` | Exact filename | Extract PR number/URL warning, unlink |
| Pending MCP plans | `.factory/mcp/plan-*.json` + `<planId>.progress.jsonl` | `plan.change === change` | Unlink plan + matching progress log (preserve `.factory/mcp/archive/`) |
| Red methods & reviews | `.factory/methods/*.json` | `record.change === change` or `attemptIds.has(record.attemptId)` | Unlink |
| Red exceptions | `.factory/exceptions/red/*.json` | `record.change === change` or `attemptIds.has(record.attemptId)` | Unlink |
| Red invalidations | `.factory/exceptions/red-invalid/*.json` | `record.change === change` or `attemptIds.has(record.attemptId)` | Unlink |
| Scoped approvals | `.factory/approvals/<id>.json` | `record.change === change` and no `<id>.revoked.json` | Write sibling `<id>.revoked.json` (never edit/delete original) |

*Alternative considered*: Only deleting files when `openspec/changes/<change>/` exists. Rejected because users frequently delete `openspec/changes/<change>/` manually before realizing `.factory/` state still blocks a fresh start; allowing `scrap` whenever at least one artifact (OpenSpec or `.factory/`) exists for `<change>` handles both cases cleanly.

### D2. Preserving Append-Only History, Immutable Approvals, and Ledger Integrity

- **Ledger**: Before deleting any session file under `orchestration/runs/`, collect the union of all `session.runId` values for `<change>` and `unmatchedOpenRunIds(project, change)`. For each `runId` not already closed in `ledger.jsonl`, append `{ event: 'run-session-closed', change, runId, reason: 'scrapped' }`, then append `{ event: 'change-scrapped', change, by, removedCount, revokedApprovalCount }`. This ensures `openOrResumeRunSession` never trips `invalid-session` on a future fresh start with the same change name.
- **Approvals**: Write sibling `<id>.revoked.json` using the same schema as `revokeApproval` (`schemaVersion: 1`, `approvalId`, `time`, `note: 'scrapped: <reason>'`, `revoker: by`, optional `principal`) so original `.json` approval tokens remain byte-for-byte immutable and auditable while `authorizes()` and `standingDecisions()` treat them as revoked.
- **Events**: For every open blocked stop for `<change>` in `events.jsonl` (including change-level stops without a task such as `triage-approval-required`), append `blocked.resolved` with `resolution: 'scrapped'`. Then append one `change.scrapped` event containing only allowlisted fields: `{ type: 'change.scrapped', time, change, by, ...(activeLockout ? { activeLockout: true } : {}), ...(branchRetained ? { branchRetained: true } : {}) }` (matching `factory-event-log` privacy/sanitization rules — no `--reason` text or file paths).
- **Decisions**: Append one markdown entry `## YYYY-MM-DD scrapped <change>` to `.factory/decisions.md` with `By`, `Reason`, and summary counts.

*Alternative considered*: Deleting `.factory/approvals/<id>.json` directly. Rejected because `idefactory` treats approval files as immutable audit artifacts and already has a first-class `.revoked.json` sibling pattern.

### D3. Authority, Active Lockout Handling, Guardrails, and Writer Lease

- **Authority**: Register `scrap-change` (`level: 'human'`, `enforcement: 'identity'`, `principalUnderV2: true`) and `clear-scrapped-branch` (`level: 'human'`, `enforcement: 'none'`) in `src/lib/authority.mjs`, and map `'change.scrapped': 'scrap-change'` in `EVENT_GATES`.
- **Active project-wide reviewer lockout**: `idefactory scrap` does **not** fail on an active lockout and never resolves or deletes `.factory/orchestration/lockouts/`. Instead, it checks `hasActiveLockout(project)`, succeeds with the scrap, includes an explicit unresolved-lockout warning in the scrap report (both text and `--json`), and sets `activeLockout: true` on the `change.scrapped` control event.
- **Execution guardrails** (all checked before any write):
  1. `assertChangeName(change)` (rejects `archive`, path traversal, or invalid names).
  2. `halted(project)` → refuse with `halted`.
  3. `--dry-run` → run `inspectScrap()` read-only without requiring `--confirm`, `--by`, `--reason`, or writer lease.
  4. Mutating mode → require `--confirm`, valid `--by <id>` (`assertIdentity`), non-empty `--reason "<why>"`, and under policy version 2 `confirmPrincipal` matching `--by`.
  5. If `inspectScrap()` finds zero artifacts for `<change>` → refuse with `change-not-found`.
  6. If `--delete-branch` is passed → check `git worktree list --porcelain` before deleting any files; if `refs/heads/factory/<change>` is checked out in the current or any linked worktree, refuse with `scrap-branch-in-use` and write nothing.
- **Writer lease**: Register `scrap` in `MUTATING` and `scrap dry-run` in `READ_ONLY` in `src/lib/writer-lease.mjs` (`if (head === 'scrap' && flags['dry-run']) return 'scrap dry-run'`).

### D4. Local Branch Retention Guard and External System Safety

- **Strictly local**: `idefactory scrap` never mutates remote Azure DevOps work items, remote pull requests, or remote git branches. It inspects `git rev-parse --verify refs/heads/factory/<change>` and `git worktree list --porcelain`, plus any `workItem` / `pullRequest` fields in `.factory/boards/<change>.json`, `.factory/triage/<change>.json`, and `.factory/pull-requests/<change>.json`, and surfaces them in `git` and `externalWarnings`.
- **Opt-in local branch deletion**: `--delete-branch` deletes only the local `factory/<change>` branch (`git branch -D factory/<change>`) after confirming it is not checked out in any worktree.
- **Retained-branch guard (`assertNoRetainedScrappedBranch(project, change)`)**:
  - When `scrap` runs without `--delete-branch` and local `refs/heads/factory/<change>` exists, `change.scrapped` records `branchRetained: true`.
  - `board claim`, `sync-tasks`, and `run` call `assertNoRetainedScrappedBranch(project, change)` before starting work on `<change>`.
  - The helper scans `events.jsonl` for the latest `change.scrapped` or `scrap.branch-cleared` event for `<change>`:
    - If no `change.scrapped` exists, or its `branchRetained` is not `true`, or a newer `scrap.branch-cleared` event already follows it → allow immediately (fast no-op, no git call).
    - Otherwise, check live git via `git rev-parse --verify refs/heads/factory/<change>`:
      - If the ref still exists → throw `BlockedError` with code `scrapped-branch-present` (`actor: 'human'`, `level: 'human'`, `retry: 'only-after-change'`, remediation `git branch -D factory/<change>` or `git branch -m factory/<change> <new-name>`).
      - If the ref no longer exists (the human deleted or renamed it) → append `{ type: 'scrap.branch-cleared', time, change }` to `events.jsonl` (and resolve any open `scrapped-branch-present` blocked stop with `resolution: 'branch-cleared'`) and proceed normally.
  - Recording `scrap.branch-cleared` once the branch is observed absent guarantees that a brand-new `factory/<change>` branch created later (e.g. by `idefactory pr open`) will never falsely re-trigger the guard.

*Alternative considered*: Writing a `.factory/scrapped/<change>.json` tombstone file to disk. Rejected because the whole purpose of `scrap` is leaving no per-change `.factory/` files behind; using the existing append-only `events.jsonl` (`change.scrapped` + `scrap.branch-cleared`) paired with live `git rev-parse` keeps the directory clean and clears automatically the moment the human deletes or renames the branch.

### D5. Mutation Ordering (Crash Safety)

Within the writer lease, mutating scrap executes in safe order:
1. Validate all preconditions (HALT, flags, identity/principal, non-empty inventory, `--delete-branch` worktree check).
2. Append `run-session-closed` entries to `ledger.jsonl` for all unclosed run sessions of `<change>`.
3. Revoke active change-scoped approvals by writing `<id>.revoked.json`.
4. Delete per-change `.factory/` files (work items, pending renumber, reconciliations, active-change, attempts, run sessions, finalizations, blocked records, board/triage/PR records, pending MCP plans/progress, methods, red exceptions/invalidations) and call `refreshIndex(project)`.
5. Remove `openspec/changes/<change>/` recursively (if present).
6. If `--delete-branch` and local `factory/<change>` exists, run `git branch -D factory/<change>`.
7. Append `decisions.md` entry, `change-scrapped` ledger entry, `blocked.resolved` events, and `change.scrapped` control event (with `activeLockout: true` if an active lockout exists and `branchRetained: true` if local `factory/<change>` was kept).

Ordering ledger closure before deleting session files guarantees that even an interrupted scrap cannot leave an `unmatchedOpenRunIds` tripwire behind.

## Risks / Trade-offs

- **[Accidental data loss of uncommitted OpenSpec edits]** → Mitigated by requiring `--confirm`, `--by`, and `--reason` on CLI, offering `--dry-run` preview, and instructing `factory-scrap` skill to always run `--dry-run` and wait for explicit human confirmation.
- **[Stale local branch confusion after keeping `factory/<change>`]** → Mitigated by recording `branchRetained: true` in `change.scrapped` and blocking `board claim`, `sync-tasks`, and `run` with `scrapped-branch-present` until the human deletes or renames `factory/<change>`.
- **[Stale remote Azure DevOps story or open PR left behind]** → Mitigated by surfacing exact work item IDs/URLs and PR numbers/URLs in `externalWarnings` before deleting the local records, without risking unauthorized external side effects.
- **[Partial cleanup if a user switches `state.location` mid-change]** → Mitigated by resolving run-state via `factoryPath()` (matching how all other commands locate run-state) and documenting that `idefactory scrap` operates on the active state location.
- **[Active project-wide reviewer lockout still blocking subsequent runs]** → Mitigated by allowing `scrap` to succeed while leaving `.factory/orchestration/lockouts/` untouched, warning explicitly in the scrap output, and recording `activeLockout: true` in `change.scrapped`.

## Resolved Design Decisions

1. **Active project-wide reviewer lockout**: `idefactory scrap` succeeds when a lockout is active, leaves `.factory/orchestration/lockouts/` unresolved, warns in the scrap report that the lockout still requires `idefactory lockout resolve`, and records `activeLockout: true` in `change.scrapped`.
2. **Scoped approvals**: Active change-scoped approvals are revoked via sibling `.revoked.json` records, leaving original `.json` approval files untouched and auditable.
3. **Local branch retention + guard**: Local `factory/<change>` is kept by default with `--delete-branch` as an opt-in human choice at scrap time. When retained, `change.scrapped` records `branchRetained: true`, and `board claim`, `sync-tasks`, and `run` refuse with `scrapped-branch-present` until the human deletes or renames `factory/<change>`, after which `scrap.branch-cleared` clears the guard.
4. **Remote state**: `idefactory scrap` is strictly local; it surfaces linked Azure DevOps work item IDs/URLs and PR URLs for manual human cleanup and never mutates remote trackers or forges.
