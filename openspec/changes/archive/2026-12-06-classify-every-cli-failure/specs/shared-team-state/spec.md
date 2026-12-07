## MODIFIED Requirements

### Requirement: Moving run state keeps every record
The upgrade command with `--state local` SHALL print the planned moves before it writes any file, SHALL keep every record byte for byte, SHALL stage the removal of the moved tracked paths from the index without committing, and SHALL write nothing on a dry run. The number of records in the local store afterward SHALL equal the number of tracked records before. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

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
