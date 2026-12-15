# human-governance Specification

## ADDED Requirements

### Requirement: Human outcome acceptance enforces human identity and policy version 2 principal
`idefactory accept <attemptId> --by <id>` SHALL require `--by` in the shared identity format and SHALL refuse the `product-owner` agent identity, the attempt's `implementerId`, and the identity that recorded the latest PO verdict. Under governance policy version 2, it SHALL require a verified principal matching `--by` and SHALL write nothing when verification fails.

#### Scenario: Policy version 2 acceptance requires a verified principal
- **WHEN** governance policy version is 2 and `idefactory accept` runs without a confirmed principal
- **THEN** the command exits non-zero and writes no human acceptance record

#### Scenario: Policy version 2 acceptance stores verified principal
- **WHEN** governance policy version is 2 and the configured verifier confirms the principal matching `--by`
- **THEN** the human acceptance record stores the verified provider, subject, issuer, and `verifiedAt`

#### Scenario: PO agent cannot accept its own verdict
- **WHEN** `idefactory accept` runs with `--by product-owner`, or with the identity that recorded the latest PO verdict
- **THEN** the command exits non-zero with an `identity-conflict` error and writes nothing

#### Scenario: Implementer cannot accept as the human PO
- **WHEN** `idefactory accept` runs with `--by` equal to the attempt's `implementerId`
- **THEN** the command exits non-zero with an `identity-conflict` error and writes nothing

### Requirement: Doctor validates tier outcomeAcceptance configuration
`idefactory doctor` SHALL validate the optional `outcomeAcceptance` boolean on each tier in `.factory/tiers.json` when present, exiting non-zero and naming `.factory/tiers.json` and the invalid tier when `outcomeAcceptance` is not a boolean.

#### Scenario: Non-boolean outcomeAcceptance fails doctor
- **WHEN** `.factory/tiers.json` sets `T1.outcomeAcceptance` to `"yes"`
- **THEN** `idefactory doctor` exits non-zero and names `.factory/tiers.json` and `T1`

### Requirement: Accept-outcome and accept commands are documented in CLI help
`idefactory help accept-outcome` and `idefactory help accept` SHALL document each usage, its flags (`--verdict`, `--by`, `--note`, `--unmet`, `--follow-up` for `accept-outcome`; `--by`, `--note`, `--principal-provider`, `--principal-subject` for `accept`), and that `accept-outcome` records the PO agent's judgment while `accept` records the human PO's acceptance of the latest verdict.

#### Scenario: Help lists accept-outcome usage
- **WHEN** `idefactory help accept-outcome` is printed
- **THEN** the output includes `--verdict`, `--by`, `--unmet`, and `--follow-up`

#### Scenario: Help lists accept usage
- **WHEN** `idefactory help accept` is printed
- **THEN** the output includes `--by`, `--principal-provider`, and `--principal-subject`
