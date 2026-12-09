# Spec Delta

## MODIFIED Requirements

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
