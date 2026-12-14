# Spec Delta

## ADDED Requirements

### Requirement: Tier review and approval configuration
Each tier entry in `.factory/tiers.json` MAY declare a `review` object specifying `humanCodeReview` (boolean), `verifiedApproval` (boolean), and `requirePolicyV2` (boolean). The default `.factory/tiers.json` scaffolded by `idefactory install` SHALL configure `T0` and `T1` with `humanCodeReview: false`, `T2` with `humanCodeReview: true`, and `T3` with `humanCodeReview: true`, `verifiedApproval: true`, and `requirePolicyV2: true`.

#### Scenario: Default tiers file includes tier review defaults
- **WHEN** `idefactory install` scaffolds `.factory/tiers.json`
- **THEN** `T0` has `humanCodeReview: false` and `verifiedApproval: false`
- **AND** `T2` has `humanCodeReview: true`
- **AND** `T3` has `humanCodeReview: true`, `verifiedApproval: true`, and `requirePolicyV2: true`

#### Scenario: Invalid review configuration fails cleanly
- **WHEN** a tier entry in `.factory/tiers.json` sets `review.humanCodeReview`, `review.verifiedApproval`, or `review.requirePolicyV2` to a non-boolean value
- **THEN** requirement resolution reports a configuration problem naming `.factory/tiers.json` and the invalid tier
