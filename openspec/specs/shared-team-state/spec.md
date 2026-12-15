# shared-team-state Specification

## Purpose
Stores the roster, routing, decisions, and per-agent memory that Cursor, Copilot, and Claude Code share.

## Requirements

### Requirement: Default roster
The system SHALL record Lead, Product Owner, Analyst, Product Manager, Architect, Engineer, Test Engineer, Security Reviewer, Reviewer, and Scribe in `.factory/team.md`, with Scribe marked as not implementing product code and Product Owner, Analyst, and Product Manager active. `.factory/routing.md` SHALL route intake/value-brief requests to Product Owner (Lead supporting), discovery to Analyst, and requirements to Product Manager (both Lead supporting, Human PO review).

#### Scenario: Default team file
- **WHEN** init finishes with the default preset
- **THEN** `team.md` names all ten roles including Product Owner (`product-owner`), Analyst (`analyst`), and Product Manager (`product-manager`) as `active`
- **AND** Scribe is marked as not implementing product code

#### Scenario: Default routing file
- **WHEN** init finishes with the default preset
- **THEN** `routing.md` includes an intake / value-brief row with Product Owner as primary
- **AND** `routing.md` includes a discovery row with Analyst as primary, Lead as supporting, and Human PO as review
- **AND** `routing.md` includes a requirements row with Product Manager as primary, Lead as supporting, and Human PO as review

### Requirement: Isolated agent memory
The system SHALL store each active role's charter and history only under `.factory/agents/<id>/`.

#### Scenario: Engineer files
- **WHEN** init finishes
- **THEN** `.factory/agents/engineer/charter.md` and `.factory/agents/engineer/history.md` exist

#### Scenario: Role files
- **WHEN** init finishes
- **THEN** each role in the default roster has a charter and history under `.factory/agents/<id>/`

### Requirement: Append-only decisions
The system SHALL append human approvals and rejections to `.factory/decisions.md` and SHALL NOT truncate that file.

#### Scenario: Second approval
- **WHEN** two approvals are recorded
- **THEN** both decision entries are present in `decisions.md`

### Requirement: Machine work state
The system SHALL store the machine execution graph and attempt evidence in the project's run-state location. A new project inside a git worktree SHALL record `state.location` as `local` in `.factory/config.json`, which places run state in the git common directory under `idefactory/` and keeps it out of the worktree. A project outside git, and a project whose `state.location` is `project` or absent, SHALL keep run state under `.factory/` as before.

#### Scenario: Initialized state
- **WHEN** init finishes in a project whose `state.location` is `project`
- **THEN** `.factory/work/index.json` and the attempts directory exist under `.factory/`

#### Scenario: Initialized state in a local location
- **WHEN** init finishes in a git worktree with the default `state.location`
- **THEN** `.factory/config.json` records `state.location` as `local`
- **AND** the work index and the attempts directory exist under `idefactory/` in the git common directory
- **AND** `.factory/work/` and `.factory/attempts/` do not exist in the worktree

#### Scenario: Project outside git
- **WHEN** init finishes in a directory that is not a git worktree
- **THEN** run state is under `.factory/`

### Requirement: Run state the tool writes stays out of the source history
Under the local location, the system SHALL keep these paths out of the worktree: `.factory/attempts/`, `.factory/work/index.json`, `.factory/work/items/`, `.factory/work/pending/`, `.factory/orchestration/`, `.factory/observability/`, `.factory/ledger.jsonl`, `.factory/active-change.json`, `.factory/identity/now.md`, and `.factory/blocked/`. A run on one work item SHALL NOT create or modify any of them in the worktree, so no commit made during the run is made up only of run state.

#### Scenario: Run to completion leaves the worktree free of run state
- **WHEN** one work item is taken from implementation to `complete` in a git project with the local location
- **THEN** `git status --porcelain` lists no path from that set
- **AND** the only changed tracked paths that `complete` leaves are the change's `tasks.md` and the scribe's agent history

#### Scenario: No state-only commit
- **WHEN** a work item is taken from implementation to completion in a throwaway project with the local location
- **THEN** no commit on the product branch has changed paths that are all run state

### Requirement: Human records stay in the worktree
Under every location, the system SHALL keep these paths in the worktree and tracked: `.factory/approvals/`, `.factory/exceptions/`, `.factory/decisions.md`, `.factory/work/reconciliations/`, `.factory/agents/`, `.factory/methods/`, `.factory/product/`, and the project configuration (`config.json`, `checks.json`, `profiles.json`, and the roster files).

#### Scenario: Approval is written to the worktree
- **WHEN** a human approval is recorded in a project with the local location
- **THEN** the approval file is under `.factory/approvals/` in the worktree

#### Scenario: Agent history is written to the worktree
- **WHEN** the scribe updates a role history in a project with the local location
- **THEN** the file is under `.factory/agents/<role>/history.md` in the worktree

#### Scenario: Product context stays in the worktree
- **WHEN** `idefactory init` runs in a git project with `state.location` set to `local`
- **THEN** `.factory/product/` files are written under `.factory/product/` in the worktree, not in the git common directory

### Requirement: Moving run state keeps every record
`upgrade --state local` SHALL print planned moves before writing, preserve records byte for byte (same count before and after), stage index removals without committing, and write nothing on dry run. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Upgrade with tracked records
- **WHEN** `idefactory upgrade --state local` runs in a git project that tracks attempt, work, and orchestration records
- **THEN** the plan lists each move before any file is moved
- **AND** the moved files in the store equal the tracked files before, byte for byte
- **AND** the moved paths are staged as removed and nothing is committed

#### Scenario: Dry run
- **WHEN** `idefactory upgrade --state local --dry-run` runs
- **THEN** the plan lists the moves
- **AND** no file or index entry changes

#### Scenario: Project outside git
- **WHEN** `idefactory upgrade --state local` runs in a directory that is not a git worktree
- **THEN** it refuses and names the reason
- **AND** no operational state changes

### Requirement: Upgrade warns on roster drift without overwriting
`idefactory upgrade` SHALL preserve existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` files (matching Governance Rule 7), and SHALL emit a warning naming any missing roles or differing roster files and encouraging `idefactory init --force-roster`.

#### Scenario: Upgrade in project missing product-owner role
- **WHEN** `idefactory upgrade` runs in a project initialized before `product-owner` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `product-owner` role and suggesting `idefactory init --force-roster`

#### Scenario: Upgrade in project missing analyst role
- **WHEN** `idefactory upgrade` runs in a project initialized before `analyst` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `analyst` role and suggesting `idefactory init --force-roster`

#### Scenario: Upgrade in project missing product-manager role
- **WHEN** `idefactory upgrade` runs in a project initialized before `product-manager` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `product-manager` role and suggesting `idefactory init --force-roster`

### Requirement: Missing role files are added without touching existing roster files
`upgrade --apply-migrations` SHALL create the missing charter and history files of any shipped role a legacy project does not have under `.factory/agents/<role>/`, and SHALL NOT create or edit a role file that already exists. Existing charters stay byte-for-byte unchanged.

#### Scenario: New role adopted, customized charter kept
- **WHEN** a project with a customized reviewer charter applies migrations and has no product-owner agent files
- **THEN** the reviewer charter is byte-for-byte unchanged
- **AND** `.factory/agents/product-owner/charter.md` and `history.md` are created from the shipped templates

#### Scenario: One missing leaf of an existing role
- **WHEN** a role has a charter but no history file and migrations are applied
- **THEN** only the missing history file is created and the charter is unchanged

### Requirement: Existing roster files are reported, not rewritten
Applying migrations SHALL NOT edit `.factory/team.md` or `.factory/routing.md`, even when they differ from the shipped templates or omit a role added since install. Roster drift SHALL still be reported by the existing upgrade warnings, naming what a migration did not change.

#### Scenario: Older team file after adopting a role
- **WHEN** migrations add the product-owner agent files to a project whose `team.md` predates that role
- **THEN** `team.md` and `routing.md` are byte-for-byte unchanged
- **AND** the run still reports the roster drift and the existing `idefactory init --force-roster` remedy

#### Scenario: Customized routing file
- **WHEN** `routing.md` holds project edits and migrations are applied
- **THEN** `routing.md` is byte-for-byte unchanged and is listed as already present, not as an addition
