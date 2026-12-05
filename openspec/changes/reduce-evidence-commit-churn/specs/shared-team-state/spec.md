## ADDED Requirements

### Requirement: A run leaves at most one state-only commit
A factory run on one work item SHALL produce at most one commit whose changed paths are all under `.factory/`, and SHALL produce none when no run state changed. A commit that also changes a path outside `.factory/` SHALL NOT count toward that limit.

#### Scenario: Throwaway run from implementation to completion
- **WHEN** one work item is taken from implementation to completion in a throwaway project
- **THEN** the commits whose changed paths are all under `.factory/` number at most one

#### Scenario: Product commit with state
- **WHEN** a commit changes product source and `.factory/` paths together
- **THEN** that commit does not count toward the limit

### Requirement: Moving stored records keeps every record
Any change that moves attempt or evidence records to another location SHALL keep every tracked record and SHALL print the planned moves before any file is written. A dry run SHALL write nothing.

#### Scenario: Upgrade with tracked records
- **WHEN** upgrade moves tracked attempt records
- **THEN** the plan lists each move before any file is moved
- **AND** the number of tracked records after the upgrade equals the number before

#### Scenario: Dry run
- **WHEN** upgrade runs with `--dry-run`
- **THEN** the plan lists the moves
- **AND** no file changes
