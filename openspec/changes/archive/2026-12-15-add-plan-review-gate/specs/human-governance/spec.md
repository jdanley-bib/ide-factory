# human-governance Specification

## ADDED Requirements

### Requirement: Plan approval enforces human identity and policy version 2 principal
`idefactory plan approve <change>` SHALL require `--approver <id>` in the shared identity format and SHALL refuse `product-owner` or a recorded brief drafter identity. Under governance policy version 2, it SHALL require a verified principal matching `--approver` and SHALL write nothing when verification fails.

#### Scenario: Policy version 2 plan approval requires a verified principal
- **WHEN** governance policy version is 2 and `idefactory plan approve <change>` runs without a confirmed principal
- **THEN** the command exits non-zero and writes no plan approval file or `decisions.md` entry

#### Scenario: Policy version 2 plan approval stores verified principal
- **WHEN** governance policy version is 2 and the configured verifier confirms the principal matching `--approver`
- **THEN** the plan approval file records the verified provider, subject, issuer, and `verifiedAt`

#### Scenario: PO agent identity cannot self-approve a plan
- **WHEN** `idefactory plan approve <change>` runs with `--approver product-owner`
- **THEN** the command exits non-zero with an `identity-conflict` error and writes nothing

### Requirement: Doctor validates tier planReview configuration
`idefactory doctor` SHALL validate the optional `planReview` boolean on each tier in `.factory/tiers.json` when present, exiting non-zero and naming `.factory/tiers.json` and the invalid tier when `planReview` is not a boolean.

#### Scenario: Non-boolean planReview fails doctor
- **WHEN** `.factory/tiers.json` sets `T1.planReview` to `"yes"`
- **THEN** `idefactory doctor` exits non-zero and names `.factory/tiers.json` and `T1`

### Requirement: Plan approve command is documented in CLI help
`idefactory help plan` and `idefactory help plan approve` SHALL document the usage, flags (`--approver`, `--note`, `--principal-provider`, `--principal-subject`, `--json`), and digest-binding behavior of `idefactory plan approve <change>`.

#### Scenario: Help lists plan approve usage
- **WHEN** `idefactory help plan approve` is printed
- **THEN** the output includes `--approver`, `--note`, `--principal-provider`, and `--principal-subject`
