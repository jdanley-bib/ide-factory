# Spec Delta

## ADDED Requirements

### Requirement: Doctor validates tier review readiness
`idefactory doctor` SHALL validate the `review` configuration of each tier in `.factory/tiers.json` when present. When an open work item has effective tier `T3` (or any tier with `requirePolicyV2: true` or `verifiedApproval: true`) and governance policy version is not 2 or no principal verifier argv is configured, `idefactory doctor` SHALL exit non-zero and name the open work item and the missing policy version 2 / principal verifier configuration.

#### Scenario: Open T3 item under policy version 1 fails doctor
- **WHEN** an open work item has effective tier `T3` and `.factory/config.json` is at governance policy version 1
- **THEN** `idefactory doctor` exits non-zero
- **AND** the report names the open work item and the policy version 2 requirement

#### Scenario: No open T3 items under policy version 1 stays healthy
- **WHEN** `.factory/tiers.json` defines `T3` with `requirePolicyV2: true`, no open work item has effective tier `T3`, and the install is otherwise healthy at policy version 1
- **THEN** `idefactory doctor` exits zero

### Requirement: Approve help lists code-review action
`idefactory help approve` SHALL list `code-review` with its task-and-revision binding and note that a profile `humanGate` of false does not waive it.

#### Scenario: Approve help includes code-review
- **WHEN** `idefactory help approve` is printed
- **THEN** `code-review` appears with its binding and non-waivable note
