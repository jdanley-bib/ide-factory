# Tasks

## 1. Authority, Failure Catalog, Event Log, and Writer Lease

- [ ] 1.1 Register `scrap-change` (`level: 'human'`, `enforcement: 'identity'`, `principalUnderV2: true`) and `clear-scrapped-branch` (`level: 'human'`, `enforcement: 'none'`) in `src/lib/authority.mjs` and map `'change.scrapped'` to `'scrap-change'` in `EVENT_GATES`; verify with unit tests in `test/authority.test.mjs` that `describeGate`, `gateLabel`, and `gateForEvent` return the expected levels, enforcement, and gate id.
- [ ] 1.2 Add `scrap-branch-in-use` and `scrapped-branch-present` (`retry: 'only-after-change'`) to `src/lib/failure-catalog.mjs`, add the `scrapped-branch-present` row (actor `human`, option `clear-scrapped-branch`) to `BLOCKED_TABLE` in `src/lib/blocked-states.mjs`, allowlist `activeLockout` and `branchRetained` in `src/lib/event-log.mjs`, and register `scrap` in `MUTATING` and `scrap dry-run` in `READ_ONLY` in `src/lib/writer-lease.mjs`; verify with `test/writer-lease.test.mjs` and `test/blocked-states.test.mjs`.

## 2. Core Scrap Inventory, Mutation Engine, and Retained-Branch Guard

- [ ] 2.1 Implement `inspectScrap(project, change)` in `src/lib/scrap.mjs` to discover all per-change files across both `project` and `local` run-state stores (`openspec/changes/<change>/`, work items, pending renumber, reconciliations, `active-change.json`, attempts, run sessions, unmatched open ledger run ids, finalization journals, blocked records, board/triage/PR records, pending MCP plans/progress, methods, red exceptions/invalidations, active change-scoped approvals), active project-wide lockout warning status, local `factory/<change>` git branch/worktree status, and external board/PR URL warnings; verify with unit tests in `test/scrap.test.mjs` that `--dry-run` reports the full inventory and mutates zero files.
- [ ] 2.2 Implement `scrapChange(project, change, options)` in `src/lib/scrap.mjs` enforcing all preconditions (`assertChangeName`, `HALT`, `--confirm`, `--by`, `--reason`, policy v2 principal verification, non-empty inventory, and `--delete-branch` worktree check), appending `run-session-closed` (`reason: 'scrapped'`) to `ledger.jsonl`, revoking active approvals via sibling `.revoked.json`, deleting per-change files and refreshing `.factory/work/index.json`, optionally deleting unattached local `factory/<change>`, and appending `decisions.md`, `blocked.resolved` (`resolution: 'scrapped'`), and `change.scrapped` (with `activeLockout: true` and `branchRetained: true` when applicable); verify with unit and integration tests in `test/scrap.test.mjs` covering `project` and `local` state locations, active-lockout warning + event recording, orphaned `.factory/` cleanup, refusal guardrails, preservation of append-only logs/unrelated changes/lockouts/archives, and clean restart (`sync-tasks`, `run`, `board claim`, `triage claim`) with the same change name.
- [ ] 2.3 Implement `assertNoRetainedScrappedBranch(project, change)` in `src/lib/scrap.mjs` and wire it into `board claim` (`src/lib/board.mjs`), `sync-tasks` (`src/lib/queue.mjs`), and `run` (`src/lib/orchestrate.mjs`) so a retained local `factory/<change>` branch refuses with `scrapped-branch-present` until deleted or renamed, then records `scrap.branch-cleared` and resolves any open stop; verify with unit and integration tests in `test/scrap.test.mjs` covering refusal, automatic clearing after branch deletion/rename, and no false positive when a fresh `factory/<change>` branch is created later.

## 3. CLI Dispatch and Contextual Help

- [ ] 3.1 Wire `idefactory scrap <change>` in `src/lib/run.mjs` (routing `--dry-run` through `withReadOnlyCommand` and mutating execution through `withWriterLease`, supporting `--json` and text output) and add targeted help for `scrap` in `src/lib/command-help.mjs`; verify with CLI tests in `test/scrap.test.mjs` and help/conformance tests in `test/cli-help.test.mjs` and `test/blocked-states.test.mjs`.

## 4. IDE Adapters, Skills, and Governance Docs

- [ ] 4.1 Add `templates/skills/factory-scrap/SKILL.md` and `templates/commands/factory-scrap.md` (requiring `--dry-run` preview and explicit human confirmation before `--confirm`), add `factory-scrap` to `COMMANDS` in `src/lib/adapters.mjs`, update `templates/skills/factory-coordinator/SKILL.md`, `templates/factory/governance.md`, and `templates/fragments/instructions.md`, and regenerate adapter copies and guidance via `scripts/build-guidance.mjs`; verify with adapter and guidance tests (`npm test`).

## 5. End-to-End Verification

- [ ] 5.1 Run the full test suite (`npm test`) and verify all unit, conformance, adapter, and end-to-end tests pass with zero regressions.
