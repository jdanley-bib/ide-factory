# Spec Delta

## MODIFIED Requirements

### Requirement: Action table
The factory SHALL define each approvable action once, in a machine-readable table. The table SHALL contain `accept`, `complete`, `publish`, `deploy`, `spend`, and `account`. Each row SHALL name what the action binds to and whether a profile `humanGate` of false can waive it. Approve, authorize, validation, help, and the governance text SHALL read the same table. Consent actions SHALL be listed in a second table that authorize reads and approve rejects.

#### Scenario: Every action is accepted
- **WHEN** approve is run with each action in the table
- **THEN** the action is accepted as valid

#### Scenario: Unknown action
- **WHEN** approve or authorize is run with an action that is in neither the table nor the consent table
- **THEN** the command exits non-zero, writes nothing, and lists the valid actions

#### Scenario: Consent action is not approvable
- **WHEN** approve is run with `share-report`
- **THEN** the command exits non-zero, writes nothing, and says the action is answered by project consent

### Requirement: Authorization check
`idefactory authorize --change <c> [--task <t>] --action <a> [--target <x>]` SHALL report whether the action is authorized and SHALL NOT write any file or perform the action. With `--json` it SHALL print `authorized`, the approval id when allowed, and otherwise a `reason` from the closed set below plus the `approve` command a human would run. It SHALL exit zero for both outcomes. For a consent action, `--change` and `--task` SHALL NOT be accepted, `--target` SHALL be required, and the answer SHALL come from project consent and name the command that sets it instead of an `approve` command.

#### Scenario: Authorized
- **WHEN** a matching valid approval exists
- **THEN** the output has `authorized: true` and names the approval id
- **AND** no file is written

#### Scenario: Not authorized
- **WHEN** no approval exists for the action
- **THEN** the output has `authorized: false` and reason `no-approval`
- **AND** it names the `approve` command with the change, action, and target filled in

#### Scenario: Revision moved
- **WHEN** an approval exists whose source revision is not the current clean HEAD
- **THEN** the reason is `revision-mismatch`

#### Scenario: Closed reason set
- **WHEN** authorize reports `authorized: false`
- **THEN** the reason is one of `no-approval`, `expired`, `revoked`, `revision-mismatch`, `dirty-worktree`, `same-approver`, `policy-mismatch`, `principal-required`, `target-mismatch`, `sharing-off`, `sharing-undecided`, or `target-not-allowed`

#### Scenario: Consent action authorized
- **WHEN** `authorize --action share-report --target github:jdanley-bib/ide-factory` runs and the effective state is `on`
- **THEN** the output has `authorized: true` and names no approval id

#### Scenario: Consent action refused
- **WHEN** the effective state is `off` or `undecided`
- **THEN** the output has `authorized: false` and reason `sharing-off` or `sharing-undecided`
- **AND** it names `idefactory reflect share on`

## ADDED Requirements

### Requirement: Consent actions
The factory SHALL define consent actions in a table separate from the approvable actions. The table SHALL contain `share-report`, whose only allowed target is `github:jdanley-bib/ide-factory`. A consent action SHALL be authorized exactly when the project's effective sharing state is `on` and the target is allowed, and SHALL NOT be recorded, waived, or revoked as an approval.

#### Scenario: Other target
- **WHEN** `authorize --action share-report --target github:someone/else` runs
- **THEN** the output has `authorized: false` and reason `target-not-allowed`

#### Scenario: Not an approval
- **WHEN** `authorize --action share-report` is authorized
- **THEN** no file under `.factory/approvals/` is created
