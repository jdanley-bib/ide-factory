# Spec Delta

## ADDED Requirements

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
