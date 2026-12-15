# Spec Delta: verification-evidence

## ADDED Requirements

### Requirement: Demo storage is factory run-state
Paths under `.factory/demo/` SHALL be factory run-state for source-revision binding and changed-path listing: they SHALL NOT by themselves make a worktree dirty, SHALL NOT make a recorded demo or check record stale, and SHALL NOT appear as changed product paths.

#### Scenario: Demo files alone stay clean
- **WHEN** the only uncommitted paths are stored demo files under `.factory/demo/`
- **AND** a check or demo is recorded
- **THEN** the clean-HEAD binding still passes and the source revision equals HEAD

#### Scenario: Demo commit keeps check evidence valid
- **WHEN** a check passed at revision R and the only paths changed between R and HEAD are under `.factory/demo/`
- **THEN** the check record remains valid at HEAD

### Requirement: One validity rule also judges demo records
`demo status` SHALL decide validity with the same git checks as check records: ancestor, non-run-state changed paths, clean worktree, and fail-closed on git error. It SHALL NOT compare a demo record's revision to HEAD on its own when run-state-only commits intervene.

#### Scenario: Gates agree on revision movement
- **WHEN** a run-state-only commit moves HEAD past a demo's recorded revision
- **THEN** `demo status` reports the demo `valid` at the new HEAD

#### Scenario: Product change makes a demo stale
- **WHEN** a product source file changed between a demo's recorded revision and HEAD
- **THEN** `demo status` reports `stale` and the reason names the changed product path
