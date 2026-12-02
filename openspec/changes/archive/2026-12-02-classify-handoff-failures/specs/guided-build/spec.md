## ADDED Requirements

### Requirement: Evidence file inside the worktree
`attempt transition` SHALL refuse an `--evidence-file` path that the verification gate would report as an uncommitted change, before it parses the file or changes the attempt. The error SHALL name the path and the cause and SHALL say to write the file outside the project or under an ignored path. The command SHALL NOT move or delete the file.

#### Scenario: Untracked file in the worktree
- **WHEN** `--evidence-file` names an untracked, non-ignored file inside the project
- **THEN** the command exits with an error that names the path and says it would leave the worktree dirty
- **AND** the attempt is not changed
- **AND** the file still exists

### Requirement: Early refusal is limited to dirty paths
The early refusal SHALL NOT apply to a path outside the project, an ignored path, a factory run-state path, or any path in a project that is not a git worktree.

#### Scenario: Not refused
- **WHEN** the evidence file is outside the project, ignored, under factory run-state, or the project is not a git worktree
- **THEN** the transition proceeds as before
