# change-scrapping Specification

## Purpose

Lets a human cleanly remove an in-flight OpenSpec change and all of its associated `.factory/` metadata so that starting over on the same user story or change name begins completely from scratch without stale state, skipped claims, or broken ledger integrity.

## ADDED Requirements

### Requirement: Scrap removes OpenSpec change and run-state execution metadata
`idefactory scrap <change> --by <id> --reason "<why>" --confirm` SHALL remove `openspec/changes/<change>/` (when present) and all per-change execution state across both `project` and `local` run-state locations: work items, pending renumber files, reconciliations, `active-change.json` (only when pointing to `<change>`), attempts, run sessions, finalization journals, and blocked records, then refresh `.factory/work/index.json`.

#### Scenario: Full cleanup allows fresh restart with the same change name
- **WHEN** a change has an OpenSpec directory, work items, attempts, run sessions, a board record, a triage record, a pull-request record, blocked records, pending MCP plans, methods, and red exceptions, and a human runs `idefactory scrap <change> --by alice --reason "restart from scratch" --confirm`
- **THEN** `openspec/changes/<change>/` and every per-change `.factory/` file for `<change>` are removed and `.factory/work/index.json` contains no items for `<change>`
- **AND** re-creating `openspec/changes/<change>/` and running `sync-tasks`, `run`, `board claim`, or `triage claim` starts from scratch without seeing prior work items, claims, triage state, or run sessions

#### Scenario: Orphaned factory metadata is cleaned when OpenSpec directory is already deleted
- **WHEN** `openspec/changes/<change>/` was already deleted manually but `.factory/` metadata for `<change>` still exists
- **THEN** `idefactory scrap <change> --by alice --reason "clean leftover state" --confirm` succeeds and removes all remaining `.factory/` metadata for `<change>`

#### Scenario: Local run-state location is cleaned
- **WHEN** `.factory/config.json` sets `state.location` to `local` and run-state files live under the git common directory's `idefactory/` store
- **THEN** `idefactory scrap <change> --by alice --reason "restart" --confirm` removes the per-change run-state files from the local store as well as worktree `.factory/` records

#### Scenario: Nothing exists for the named change
- **WHEN** neither `openspec/changes/<change>/` nor any `.factory/` metadata exists for `<change>`
- **THEN** `idefactory scrap <change>` exits non-zero with classified code `change-not-found` and writes nothing

### Requirement: Scrap removes per-change integration and evidence metadata
`idefactory scrap <change>` SHALL also remove all per-change integration and evidence records under `.factory/`: `.factory/boards/<change>.json`, `.factory/triage/<change>.json`, `.factory/pull-requests/<change>.json`, pending `.factory/mcp/` plans and progress logs for `<change>`, `.factory/methods/` records for `<change>`, and `.factory/exceptions/red/` and `.factory/exceptions/red-invalid/` records for `<change>`.

#### Scenario: Board and triage records no longer block or skip fresh claims
- **WHEN** `<change>` had `.factory/boards/<change>.json`, `.factory/triage/<change>.json`, `.factory/pull-requests/<change>.json`, pending MCP plans, methods, and red exceptions, and is scrapped
- **THEN** all of those files for `<change>` are removed
- **AND** subsequent `board claim` or `triage claim` treats `<change>` as a first claim rather than skipping or resuming prior state

### Requirement: Scrap closes unclosed run sessions in the ledger
Before deleting run-session files for `<change>`, `idefactory scrap` SHALL append a `run-session-closed` line with `reason: "scrapped"` to `.factory/ledger.jsonl` for every run id belonging to `<change>` that has an open session or an unmatched `run-session-opened` entry in `ledger.jsonl`, and SHALL append a `change-scrapped` ledger entry.

#### Scenario: Fresh run after scrap does not trip ledger integrity
- **WHEN** a change has an open or paused run session recorded in `.factory/ledger.jsonl`, the change is scrapped, and a new change with the same name later runs `idefactory run --change <change>`
- **THEN** `ledger.jsonl` contains a `run-session-closed` entry for the scrapped session id
- **AND** `idefactory run --change <change>` opens a fresh run session without failing with `invalid-session`

### Requirement: Scrap revokes change-scoped approvals without mutating immutable records
For every active (non-revoked) scoped approval under `.factory/approvals/` whose `change` equals `<change>`, `idefactory scrap` SHALL write a sibling `<id>.revoked.json` record referencing the scrap reason and actor, and SHALL leave the original `<id>.json` approval file byte-for-byte unchanged.

#### Scenario: Active approval cannot authorize a restarted change
- **WHEN** `<change>` had an active scoped approval or standing authorization under `.factory/approvals/` and is scrapped
- **THEN** a sibling `.revoked.json` file is written for that approval and the original `.json` file is unchanged
- **AND** a restarted change with the same name is not authorized by the scrapped approval

### Requirement: Scrap preserves append-only logs, archived changes, lockouts, and unrelated changes
`idefactory scrap` SHALL append one decision entry to `.factory/decisions.md` and SHALL NOT truncate or modify prior entries in `.factory/decisions.md`, `.factory/ledger.jsonl`, `.factory/observability/events.jsonl`, or `.factory/agents/<role>/history.md`. It SHALL NOT delete or alter `.factory/reflections/`, `.factory/orchestration/lockouts/`, `openspec/changes/archive/`, or any file belonging to another change.

#### Scenario: Unrelated change and team memory remain intact
- **WHEN** two changes `alpha` and `beta` exist alongside `.factory/decisions.md` entries, agent history files, and an archived change
- **THEN** scrapping `alpha` leaves `beta`'s OpenSpec directory, work items, attempts, runs, board/triage/PR records, `active-change.json` (when pointing to `beta`), archived changes, and all prior append-only log lines byte-for-byte intact
- **AND** `.factory/decisions.md` gains one appended scrap entry for `alpha`

#### Scenario: Active lockout is not silently cleared
- **WHEN** a project-wide reviewer lockout is active and a human scraps `<change>`
- **THEN** `idefactory scrap` succeeds and leaves the lockout record under `.factory/orchestration/lockouts/` active and unresolved
- **AND** the scrap report warns that an active lockout still requires `idefactory lockout resolve` and the `change.scrapped` control event records `activeLockout: true`

### Requirement: Scrap requires human confirmation and identity guardrails
Mutating execution of `idefactory scrap <change>` SHALL refuse and write nothing when `HALT` is present, when `--confirm` is omitted, when `--by <id>` is missing or invalid, when `--reason "<why>"` is missing or empty, or (under governance policy version 2) when `--principal-provider` and `--principal-subject` do not verify a principal matching `--by`.

#### Scenario: Missing confirm flag writes nothing
- **WHEN** a caller runs `idefactory scrap <change> --by alice --reason "restart"` without `--confirm` and without `--dry-run`
- **THEN** the command exits non-zero with classified code `invalid-usage`
- **AND** no files are deleted, revoked, or appended

#### Scenario: HALT blocks scrap
- **WHEN** a `HALT` file exists in the project root and `idefactory scrap <change> --by alice --reason "restart" --confirm` runs
- **THEN** the command exits non-zero with classified code `halted` and writes nothing

#### Scenario: Policy version 2 requires verified principal
- **WHEN** the project uses governance policy version 2 and `idefactory scrap <change> --by alice --reason "restart" --confirm` is run without a verified principal matching `alice`
- **THEN** the command exits non-zero with classified code `verified-principal-required` or `identity-conflict` and writes nothing

### Requirement: Dry-run previews the full scrap inventory read-only
`idefactory scrap <change> --dry-run [--json]` SHALL be strictly read-only, SHALL NOT require `--confirm`, `--by`, or `--reason`, and SHALL report every file and directory that would be removed, every approval that would be revoked, every unclosed run session that would be closed in the ledger, whether a local `factory/<change>` git branch or linked worktree exists, and any external board work item or pull request URL recorded for `<change>`.

#### Scenario: Dry-run reports inventory without mutating state
- **WHEN** a caller runs `idefactory scrap <change> --dry-run --json` on an existing change
- **THEN** stdout is one JSON object (`schemaVersion: 1`, `dryRun: true`) listing `remove`, `revokeApprovals`, `closeRunSessions`, `git`, and `externalWarnings`
- **AND** no file under `openspec/` or `.factory/` is created, modified, or deleted

### Requirement: Git branches and external systems are safe by default
By default, `idefactory scrap` SHALL NOT delete any local or remote git branch, reset working-tree source files, or mutate remote trackers or pull requests; it SHALL surface any detected `factory/<change>` branch, linked worktree, board work item URL, or pull request URL in its report.

#### Scenario: Default scrap preserves local branch and reports external links
- **WHEN** `<change>` has a local `factory/<change>` branch, a board record with work item URL, and a pull-request record with PR URL, and a human runs `idefactory scrap <change> --by alice --reason "restart" --confirm` without `--delete-branch`
- **THEN** local `factory/<change>` branch still exists and no remote tracker or forge call is made
- **AND** the output reports the local branch name, work item URL, and pull request URL for manual follow-up

### Requirement: Opt-in local branch deletion refuses checked-out branches
When `--delete-branch` is passed with `--confirm`, `idefactory scrap` SHALL delete only the local `factory/<change>` git branch if it exists and is not checked out in any worktree, and SHALL refuse with `scrap-branch-in-use` before deleting any files if that branch is checked out.

#### Scenario: Opt-in local branch deletion refuses if branch is checked out
- **WHEN** `factory/<change>` is currently checked out in the working tree or a linked worktree and `--delete-branch` is passed
- **THEN** `idefactory scrap` exits non-zero with classified code `scrap-branch-in-use`
- **AND** neither the branch nor any OpenSpec or `.factory/` file is deleted

### Requirement: Retained local branch blocks fresh start until cleared by a human
When `idefactory scrap <change>` retains an existing local `factory/<change>` branch, it SHALL record `branchRetained: true` in the `change.scrapped` event. Subsequent `board claim`, `sync-tasks`, and `run` commands for `<change>` SHALL refuse with `scrapped-branch-present` until `refs/heads/factory/<change>` no longer exists, at which point they SHALL record `scrap.branch-cleared` and proceed.

#### Scenario: Retained branch blocks sync-tasks, run, and board claim
- **WHEN** `<change>` was scrapped without `--delete-branch` while local `factory/<change>` existed, and a caller later runs `sync-tasks <change>`, `run --change <change>`, or `board claim <change>` while `factory/<change>` still exists
- **THEN** the command refuses with classified blocked-state code `scrapped-branch-present` and instructs a human to delete or rename `factory/<change>`

#### Scenario: Deleting or renaming the retained branch clears the guard permanently
- **WHEN** a human deletes or renames the retained `factory/<change>` branch and then runs `sync-tasks <change>` or `run --change <change>`
- **THEN** the factory records `scrap.branch-cleared` in `.factory/observability/events.jsonl` and proceeds normally
- **AND** creating a new `factory/<change>` branch later (such as via `idefactory pr open`) does not re-trigger `scrapped-branch-present`
