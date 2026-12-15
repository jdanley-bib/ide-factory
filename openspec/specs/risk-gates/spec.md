# risk-gates Specification

## Purpose
Makes profile human gates and scoped approvals executable, and requires the security stage plus its evidence before review of security-sensitive work.

## Requirements

### Requirement: Profile human gate
The run and complete commands SHALL read `humanGate` from the work item's verification profile. When that value is true, accepting the attempt and completing the item SHALL each require a valid scoped approval for that action. Without it, run SHALL emit no request and SHALL report stop reason `human-gate` without closing the session. Complete SHALL exit with an error and SHALL NOT mark the item done.

#### Scenario: Accept stops at the gate
- **WHEN** `humanGate` is true, no valid `accept` approval exists, and the next step would accept the attempt
- **THEN** run prints no orchestration request
- **AND** the reported stop reason is `human-gate`
- **AND** the run session stays open

#### Scenario: Completion stops at the gate
- **WHEN** `humanGate` is true and no valid `complete` approval exists
- **THEN** complete exits with an error
- **AND** the work item is not done

### Requirement: Missing gate value
When the verification profile is missing, or `humanGate` is not a boolean, the factory SHALL treat the gate as true.

#### Scenario: Non-boolean gate
- **WHEN** the profile `humanGate` is not a boolean and no valid approval exists
- **THEN** run reports stop reason `human-gate` and prints no orchestration request

### Requirement: Scoped approval
An approval SHALL record the change, task, source revision, action, approver, issuance time, expiry time, and policy version. The action SHALL be one of the actions in the action table. The approver SHALL differ from the implementer. A task-bound approval SHALL authorize its action only while the source revision equals the current clean HEAD and the policy version matches. A standing authorization is separate and is not bound to a task or revision.

#### Scenario: Matching approval authorizes the action
- **WHEN** every scope field matches the attempt, the current clean HEAD, and the requested action
- **THEN** that action is authorized

#### Scenario: Mismatched scope does not authorize
- **WHEN** the change, task, source revision, action, or policy version differs from the attempt
- **THEN** the approval does not authorize the action

#### Scenario: Same approver and implementer
- **WHEN** the approver identifier equals the implementer identifier
- **THEN** the approval does not authorize the action

#### Scenario: External-effect action approval
- **WHEN** an approval for `deploy` matches the change, task, target, current clean HEAD, and policy version
- **THEN** `deploy` is authorized for that target

### Requirement: Approval write keeps the bound revision
After a successful approve whose only new uncommitted paths are the approval file and `.factory/decisions.md`, that approval SHALL still authorize its action at the same HEAD.

#### Scenario: Gate matches after approve
- **WHEN** approve succeeds and the only new uncommitted paths are the approval file and `.factory/decisions.md`
- **THEN** the approval authorizes its action
- **AND** the source revision is unchanged

### Requirement: Policy version 2 approval schema
When governance policy version is 2, only a schema version 2 approval whose approver equals a verified principal subject SHALL authorize the action. A schema version 1 approval SHALL NOT authorize an action at policy version 2. At policy version 1, a schema version 1 approval SHALL authorize as before.

#### Scenario: Policy version 2 rejects a schema 1 approval
- **WHEN** governance policy version is 2 and the only matching approval is schema version 1
- **THEN** the approval does not authorize the action

#### Scenario: Verified principal authorizes policy version 2
- **WHEN** governance policy version is 2 and a schema version 2 approval matches the action and its approver equals the verified principal subject
- **THEN** that action is authorized

### Requirement: Approval lifetime
The expiry time SHALL be later than issuance. A task-bound approval SHALL expire no more than 24 hours after issuance, and a standing authorization no more than the policy maximum after issuance. An approval SHALL authorize only when the current time is at or after issuance and before expiry.

#### Scenario: Expired approval
- **WHEN** the current time is at or after the expiry time
- **THEN** the approval does not authorize the action

#### Scenario: Lifetime too long
- **WHEN** a task-bound approval's expiry is more than 24 hours after issuance
- **THEN** the approval is not valid

### Requirement: Security stage
When `securityProfile` is `security-sensitive`, or a check is security-patterned (for example threat-review, sast, secret, or audit) — including security-patterned checks required by the work item's effective risk tier in `.factory/tiers.json` — the attempt SHALL enter `security-checking` before `awaiting-review`. A transition from `verifying` to `awaiting-review` SHALL be rejected and SHALL leave the state unchanged. `verificationProfile` alone SHALL NOT require this stage.

#### Scenario: Bypass is rejected
- **WHEN** security-sensitive work transitions from `verifying` to `awaiting-review`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

#### Scenario: Profile name alone does not require the stage
- **WHEN** the only security-looking value is `verificationProfile` and no security-patterned check or `securityProfile` is set
- **THEN** a transition from `verifying` to `awaiting-review` is legal

#### Scenario: T2 tier with security-patterned checks requires the security stage
- **WHEN** a work item has effective tier `T2` whose configured checks include `sast`, `secret-scan`, or `dependency-audit`
- **THEN** the attempt must enter `security-checking` before `awaiting-review`

#### Scenario: T0 tier without security-patterned checks skips the security stage
- **WHEN** a work item has effective tier `T0` with only `lint` and `build` required and `securityProfile` is not `security-sensitive`
- **THEN** a transition from `verifying` to `awaiting-review` is legal

### Requirement: Security evidence
Moving from `security-checking` to `awaiting-review` SHALL require a passing CLI security record for each required security check kind, bound to that attempt and the current clean source revision. A red result or a caller-supplied security payload SHALL NOT count. Required security kinds are the security-patterned kinds in the item's required checks. With none, the required kind SHALL be `threat-review` when `securityProfile` was set explicitly, and none when it was inferred.

#### Scenario: Missing security record
- **WHEN** security-checking work moves to `awaiting-review` without a passing CLI security record
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Passing record allows review
- **WHEN** a passing CLI security record for each required kind is bound to the attempt and the current clean source revision
- **THEN** the transition to `awaiting-review` succeeds

#### Scenario: Red result is not security evidence
- **WHEN** the only new security result is a recorded red result
- **THEN** the transition to `awaiting-review` is rejected

#### Scenario: Inferred security profile with nothing registered
- **WHEN** an item's `securityProfile` was inferred from its title, no security-patterned kind is required, and the attempt is in `security-checking`
- **THEN** the transition to `awaiting-review` succeeds without a CLI security record

#### Scenario: Explicit security profile still needs threat review
- **WHEN** an item's factory block sets `securityProfile` to `security-sensitive` and lists no security-patterned check
- **THEN** the transition from `security-checking` to `awaiting-review` is rejected until a passing `threat-review` record exists

#### Scenario: Registered security kind is required
- **WHEN** an item's `securityProfile` was inferred and `sast` is registered and in its required checks
- **THEN** a passing `sast` record is required to leave `security-checking`

### Requirement: Ungated review
When `humanGate` is false and the security stage is not required, run SHALL request review without an approval, and a transition from `verifying` to `awaiting-review` SHALL be legal.

#### Scenario: False gate
- **WHEN** `humanGate` is false and the work is not security-sensitive
- **THEN** run may request review without an approval

### Requirement: Skill stop text
Each shipped factory-run skill copy SHALL describe `human-gate` as the stop for a true profile `humanGate`, and SHALL NOT describe that stop as the release profile alone.

#### Scenario: Skill copies
- **WHEN** the factory-run skill copies under `.cursor/skills`, `.github/skills`, `.agents/skills`, `.claude/skills`, and `templates/skills` are read
- **THEN** each describes `human-gate` as the profile `humanGate` stop
- **AND** none limits that stop to the release profile alone

### Requirement: Security review verdict
When a work item requires the security stage, moving from `security-checking` to `awaiting-review` SHALL require a stored verdict of `ACCEPT` and a security reviewer identity distinct from the implementer. Without both, the transition SHALL be rejected and the attempt SHALL stay in `security-checking`. A stored `REJECT` with a distinct security reviewer identity SHALL move any attempt in `security-checking` directly to `rejected`.

#### Scenario: Missing verdict blocks review
- **WHEN** security-stage work has no stored verdict and the next step would move it to `awaiting-review`
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Same reviewer and implementer is rejected
- **WHEN** the stored security reviewer identity equals the implementer identity
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Accepted verdict advances to review
- **WHEN** a stored verdict of `ACCEPT` and a distinct security reviewer identity are present
- **THEN** the transition to `awaiting-review` succeeds

#### Scenario: Rejected verdict ends the attempt
- **WHEN** a stored verdict of `REJECT` and a distinct security reviewer identity are present
- **THEN** the attempt transitions directly to `rejected`
- **AND** no review request is made

#### Scenario: Rejection needs a verdict and a distinct reviewer
- **WHEN** an attempt in `security-checking` moves to `rejected` without a `REJECT` verdict, without a security reviewer identity, or with one equal to the implementer
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Rejection after the work item changed
- **WHEN** an attempt is in `security-checking` and its work item no longer requires the security stage, or cannot be found
- **THEN** a `REJECT` verdict with a distinct security reviewer identity still moves it to `rejected`

#### Scenario: Work not requiring the stage is unaffected
- **WHEN** the work item does not require the security stage and its attempt in `security-checking` moves to `awaiting-review`
- **THEN** the `ACCEPT` verdict and security reviewer requirements do not apply to that transition
- **AND** a `REJECT` still follows the rule above

### Requirement: Action table
Approvable actions (`accept`, `complete`, `publish`, `deploy`, `spend`, `account`) SHALL be defined once in a machine-readable table (binding + `humanGate: false` waivability) read by approve, authorize, validation, help, and governance text; consent actions SHALL live in a second table that authorize reads and approve rejects. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Every action is accepted
- **WHEN** approve is run with each action in the table
- **THEN** the action is accepted as valid

#### Scenario: Unknown action
- **WHEN** approve or authorize is run with an action that is in neither the table nor the consent table
- **THEN** the command exits non-zero, writes no operational state, and lists the valid actions

#### Scenario: Consent action is not approvable
- **WHEN** approve is run with `share-report`
- **THEN** the command exits non-zero, writes no operational state, and says the action is answered by project consent

### Requirement: External-effect actions always need approval
The actions `publish`, `deploy`, `spend`, and `account` SHALL require a valid authorization whatever the profile `humanGate` value. Only `accept` and `complete` MAY be waived by a profile `humanGate` of false.

#### Scenario: Profile gate off does not waive deploy
- **WHEN** the profile `humanGate` is false and no valid authorization for `deploy` exists
- **THEN** `deploy` is not authorized

### Requirement: Authorization check
`idefactory authorize` SHALL report authorization without writing or acting, exiting zero for both outcomes; `--json` prints `authorized`, approval id or closed-set `reason`, and the `approve` command. Consent actions SHALL reject `--change`/`--task`, require `--target`, and read project consent. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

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
Under policy version 2, a verified principal MAY record a standing authorization bound to one change, external-effect action, and target (no task/revision), expiring within the policy max (default 168h, max 720h). Policy version 1 and `accept`/`complete` SHALL refuse standing authorizations. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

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
Consent actions SHALL live in a separate table containing `share-report` (allowed target `github:jdanley-bib/ide-factory`). It SHALL be authorized iff effective sharing state is `on` and target is allowed, and SHALL NOT be recorded, waived, or revoked as an approval. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Other target
- **WHEN** `authorize --action share-report --target github:someone/else` runs
- **THEN** the output has `authorized: false` and reason `target-not-allowed`

#### Scenario: Not an approval
- **WHEN** `authorize --action share-report` is authorized
- **THEN** no file under `.factory/approvals/` is created

### Requirement: Security stage entry is guarded
A transition from `verifying` to `security-checking` SHALL be accepted only for work that requires the security stage, using the same test that makes `verifying` to `awaiting-review` illegal. For other work, and for an attempt with no work item, it SHALL be rejected and the attempt SHALL stay in `verifying`.

#### Scenario: Work that requires the stage
- **WHEN** a security-sensitive attempt in `verifying` moves to `security-checking`
- **THEN** the transition succeeds

#### Scenario: Work that does not require the stage
- **WHEN** an attempt whose work item has no `security-sensitive` profile and no security-patterned check moves from `verifying` to `security-checking`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

#### Scenario: Attempt with no work item
- **WHEN** an attempt whose work item cannot be found moves from `verifying` to `security-checking`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

### Requirement: Run requests the stage for the work that may enter it
`run` SHALL request the security reviewer to enter `security-checking` for an attempt in `verifying` exactly when that transition would be accepted, and SHALL request review otherwise.

#### Scenario: Request matches the guard
- **WHEN** a work item's checks or profile make it require the stage
- **THEN** `run` requests the security reviewer and the requested transition is accepted

#### Scenario: No stage requested
- **WHEN** a work item does not require the stage
- **THEN** `run` requests review, not the security reviewer

### Requirement: Dedicated code-review approval action
`APPROVAL_ACTIONS` SHALL include a `code-review` action with kind `gate`, binding `task and revision`, and `waivableByProfile: false`. A profile `humanGate` of false SHALL NOT waive a `code-review` requirement.

#### Scenario: Code-review action is accepted by approve
- **WHEN** `idefactory approve` runs with `--action code-review` and valid task/revision scope fields
- **THEN** the approval record is written with action `code-review`

### Requirement: Tier-based human code review on completion
When `.factory/tiers.json` is present and the work item's effective tier requires `humanCodeReview`, `idefactory complete` SHALL fail closed unless a valid scoped `code-review` approval distinct from the implementer is bound to the attempt's current clean source revision. An agent-only review or a `complete` approval alone SHALL NOT satisfy a tier's `humanCodeReview` requirement.

#### Scenario: T2 item without human code review is refused
- **WHEN** a `T2` work item has passing checks and an agent review on its attempt, and no `code-review` approval is recorded
- **THEN** `idefactory complete` exits with a blocked error naming the missing human code review
- **AND** the work item is not marked done

#### Scenario: T2 item with only a complete approval is refused
- **WHEN** a `T2` work item has a valid `complete` approval but no `code-review` approval
- **THEN** `idefactory complete` exits with a blocked error naming the missing human code review
- **AND** the work item is not marked done

#### Scenario: T2 item with code-review approval completes
- **WHEN** a `T2` work item has passing checks and a valid `code-review` approval distinct from the implementer bound to the current clean HEAD
- **THEN** `idefactory complete` allows completion to proceed

### Requirement: T3 verified-principal approval under policy version 2
When `.factory/tiers.json` is present and the work item's effective tier requires `verifiedApproval` or `requirePolicyV2` (default for `T3`), `idefactory complete` SHALL fail closed unless governance policy version is 2 and a valid schema version 2 `complete` approval from a verified principal distinct from the implementer authorizes the current clean source revision.

#### Scenario: T3 item with unverified principal is refused
- **WHEN** a `T3` work item is approved by an unverified principal or under governance policy version 1
- **THEN** `idefactory complete` exits with a blocked error naming the missing verified-principal approval or policy version 2 requirement
- **AND** the work item is not marked done

#### Scenario: T3 item with verified principal under policy version 2 completes
- **WHEN** governance policy version is 2 and a `T3` work item has passing checks, a valid `code-review` approval, and a valid schema version 2 `complete` approval from a verified principal distinct from the implementer
- **THEN** `idefactory complete` allows completion to proceed

### Requirement: T0 completion requires no human gate
When `.factory/tiers.json` is present and a work item's effective tier is `T0` with `humanCodeReview: false` and `verifiedApproval: false`, `idefactory complete` SHALL NOT require a human review or human `complete` approval once `lint` and `build` checks pass, even if a legacy profile would otherwise default `humanGate` to true.

#### Scenario: T0 item completes without a human
- **WHEN** a `T0` work item has passing `lint` and `build` checks and no human approval or human code review
- **THEN** `idefactory complete` succeeds without requiring a human gate

### Requirement: Outcome verdict gate on acceptance
When an attempt transitions from `awaiting-review` to `accepted`, the factory SHALL refuse the transition before mutating the attempt if `outcome` is `not met` (stating that an attempt with `outcome` `not met` cannot be accepted) or if `outcome` is `partly` without non-empty `notes` (stating that `outcome` `partly` requires `notes`).

#### Scenario: Outcome not met blocks acceptance via transition
- **WHEN** a reviewer runs `idefactory attempt transition <attemptId> accepted` with `outcome` of `not met` and `proportionality` of `fine`
- **THEN** the command exits non-zero stating that an attempt with `outcome` `not met` cannot be accepted
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome not met blocks acceptance via intent command
- **WHEN** a reviewer runs `idefactory attempt accept <attemptId> --by reviewer-1 --outcome "not met" --proportionality fine`
- **THEN** the command exits non-zero stating that an attempt with `outcome` `not met` cannot be accepted
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome partly without notes blocks acceptance
- **WHEN** a reviewer accepts an attempt in `awaiting-review` with `outcome` of `partly`, `proportionality` of `fine`, and empty or omitted `notes`
- **THEN** the command exits non-zero stating that `outcome` `partly` requires non-empty `notes`
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome met or partly with notes allows acceptance
- **WHEN** a reviewer accepts an attempt in `awaiting-review` with `outcome` of `met` (with or without `notes`) or `outcome` of `partly` with non-empty `notes`, and a valid `proportionality` value
- **THEN** the outcome gate does not refuse the transition
