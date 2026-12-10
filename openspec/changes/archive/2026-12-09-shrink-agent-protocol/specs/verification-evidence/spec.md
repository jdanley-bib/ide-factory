# Spec Delta

## ADDED Requirements

### Requirement: Repo-state evidence collection for intent transitions
When an intent command moves an attempt into `verifying`, the CLI SHALL derive `baseRev` and `changedFiles` from repository state without caller-supplied JSON. `baseRev` SHALL use the attempt's `startRevision` or current git HEAD. `changedFiles` SHALL list unique, sorted repo-relative paths changed since `baseRev`, excluding factory run-state paths. Outside git, `baseRev` SHALL be null and `changedFiles` empty.

#### Scenario: Committed product changes are collected automatically
- **WHEN** an attempt started at revision `R`, the implementer commits changes to `src/a.mjs` and `test/a.test.mjs`, and runs `idefactory attempt ready <attemptId>`
- **THEN** the stored `evidence.baseRev` equals `R`
- **AND** `evidence.changedFiles` equals `["src/a.mjs", "test/a.test.mjs"]`

#### Scenario: Factory run-state paths are excluded from changedFiles
- **WHEN** only `.factory/attempts/x.json` and `src/a.mjs` changed since `baseRev` and `idefactory attempt ready <attemptId>` runs
- **THEN** `evidence.changedFiles` contains `src/a.mjs` and does not contain `.factory/attempts/x.json`

#### Scenario: Non-git directory degrades cleanly
- **WHEN** `idefactory attempt ready <attemptId>` runs in a project that is not a git repository
- **THEN** `evidence.baseRev` is `null` and `evidence.changedFiles` is `[]`
- **AND** clean-HEAD verification and completion gates remain unchanged
