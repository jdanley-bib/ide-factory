## MODIFIED Requirements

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

## ADDED Requirements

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
Under every location, the system SHALL keep these paths in the worktree and tracked: `.factory/approvals/`, `.factory/exceptions/`, `.factory/decisions.md`, `.factory/work/reconciliations/`, `.factory/agents/`, `.factory/methods/`, and the project configuration (`config.json`, `checks.json`, `profiles.json`, and the roster files).

#### Scenario: Approval is written to the worktree
- **WHEN** a human approval is recorded in a project with the local location
- **THEN** the approval file is under `.factory/approvals/` in the worktree

#### Scenario: Agent history is written to the worktree
- **WHEN** the scribe updates a role history in a project with the local location
- **THEN** the file is under `.factory/agents/<role>/history.md` in the worktree

### Requirement: Moving run state keeps every record
The upgrade command with `--state local` SHALL print the planned moves before it writes any file, SHALL keep every record byte for byte, SHALL stage the removal of the moved tracked paths from the index without committing, and SHALL write nothing on a dry run. The number of records in the local store afterward SHALL equal the number of tracked records before.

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
- **AND** nothing changes
