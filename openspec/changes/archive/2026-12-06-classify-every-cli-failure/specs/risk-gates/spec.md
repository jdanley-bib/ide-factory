## MODIFIED Requirements

### Requirement: Action table
The factory SHALL define each approvable action once, in a machine-readable table. The table SHALL contain `accept`, `complete`, `publish`, `deploy`, `spend`, and `account`. Each row SHALL name what the action binds to and whether a profile `humanGate` of false can waive it. Approve, authorize, validation, help, and the governance text SHALL read the same table. Consent actions SHALL be listed in a second table that authorize reads and approve rejects. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Every action is accepted
- **WHEN** approve is run with each action in the table
- **THEN** the action is accepted as valid

#### Scenario: Unknown action
- **WHEN** approve or authorize is run with an action that is in neither the table nor the consent table
- **THEN** the command exits non-zero, writes no operational state, and lists the valid actions

#### Scenario: Consent action is not approvable
- **WHEN** approve is run with `share-report`
- **THEN** the command exits non-zero, writes no operational state, and says the action is answered by project consent

### Requirement: Authorization check
`idefactory authorize --change <c> [--task <t>] --action <a> [--target <x>]` SHALL report whether the action is authorized and SHALL NOT write any file or perform the action. With `--json` it SHALL print `authorized`, the approval id when allowed, and otherwise a `reason` from the closed set below plus the `approve` command a human would run. It SHALL exit zero for both outcomes. For a consent action, `--change` and `--task` SHALL NOT be accepted, `--target` SHALL be required, and the answer SHALL come from project consent and name the command that sets it instead of an `approve` command. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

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

### Requirement: Standing authorization
At policy version 2, a verified principal MAY record a standing authorization bound to one change, one external-effect action, and one target, with no task and no revision. It SHALL expire no later than the governance policy maximum, which SHALL default to 168 hours and SHALL be configurable up to 720 hours. At policy version 1, and for `accept` and `complete`, a standing authorization SHALL NOT be recorded. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Standing authorization across commits
- **WHEN** a valid standing authorization for `deploy` of the change to target `staging` exists and HEAD has moved
- **THEN** authorize reports `deploy` of that change to `staging` as authorized

#### Scenario: Other target
- **WHEN** the requested target differs from the standing authorization's target
- **THEN** the reason is `target-mismatch`

#### Scenario: Standing gate action refused
- **WHEN** a standing authorization is requested for `accept`
- **THEN** the command exits non-zero and writes no operational state

#### Scenario: Policy version 1
- **WHEN** a standing authorization is requested at policy version 1
- **THEN** the command exits non-zero and writes no operational state

#### Scenario: Lifetime above the maximum
- **WHEN** a standing authorization's expiry exceeds the policy maximum
- **THEN** the command exits non-zero and writes no operational state

### Requirement: Revocation
`idefactory revoke <id> --note "..."` SHALL record a revocation for an existing approval or standing authorization in the approvals directory and `decisions.md`, and the revoked record SHALL NOT authorize any action afterward. The original record SHALL be left unchanged. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Revoked
- **WHEN** an authorization is revoked
- **THEN** authorize reports reason `revoked`
- **AND** the original approval file is unchanged

#### Scenario: Unknown id
- **WHEN** revoke names an id with no approval
- **THEN** the command exits non-zero and writes no operational state

### Requirement: Consent actions
The factory SHALL define consent actions in a table separate from the approvable actions. The table SHALL contain `share-report`, whose only allowed target is `github:jdanley-bib/ide-factory`. A consent action SHALL be authorized exactly when the project's effective sharing state is `on` and the target is allowed, and SHALL NOT be recorded, waived, or revoked as an approval. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Other target
- **WHEN** `authorize --action share-report --target github:someone/else` runs
- **THEN** the output has `authorized: false` and reason `target-not-allowed`

#### Scenario: Not an approval
- **WHEN** `authorize --action share-report` is authorized
- **THEN** no file under `.factory/approvals/` is created
