# Spec Delta: performance-insights

## ADDED Requirements

### Requirement: Accepted attempt independence level reporting
`idefactory insights` SHALL report the independence level (`principal-independent`, `session-independent`, `identity-only`, or `unknown` for older attempts lacking the field) for every accepted or finalized attempt, along with summary counts by level, in both text and JSON output.

#### Scenario: Insights lists independence level per accepted attempt
- **WHEN** the project holds accepted or finalized attempts with `principal-independent`, `session-independent`, and `identity-only` levels
- **THEN** `idefactory insights` reports each accepted attempt's id and independence level and the count for each level in both text and JSON output

#### Scenario: Older accepted attempts without independence level
- **WHEN** an accepted or finalized attempt written before this change has no recorded `independenceLevel`
- **THEN** `idefactory insights` reports its independence level as `unknown` without failing or marking the attempt corrupt
