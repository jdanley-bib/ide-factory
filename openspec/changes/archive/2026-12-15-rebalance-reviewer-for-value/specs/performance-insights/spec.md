## ADDED Requirements

### Requirement: Proportionality verdict share reporting
`idefactory insights` SHALL report the share of reviewed attempts with `proportionality` equal to `excessive` (among attempts that recorded a `proportionality` verdict), along with counts by `proportionality` (`fine`, `excessive`, `insufficient`) and `outcome` (`met`, `partly`, `not met`), in both text and JSON output. Older attempts without `outcome` or `proportionality` fields SHALL NOT fail the report or be counted in the proportionality-share denominator.

#### Scenario: Excessive proportionality share is reported
- **WHEN** the project holds four reviewed attempts with `proportionality` verdicts `excessive`, `fine`, `fine`, and `insufficient`
- **THEN** `idefactory insights` reports an excessive-proportionality share of 1 of 4 (25%) in both text and JSON output
- **AND** it reports the counts for `fine`, `excessive`, and `insufficient`

#### Scenario: Older attempts without proportionality verdicts
- **WHEN** the project holds older reviewed attempts that have no `proportionality` or `outcome` field alongside newer attempts that do
- **THEN** `idefactory insights` computes the excessive-proportionality share over only the attempts that recorded `proportionality`
- **AND** older attempts do not cause errors or count as corrupt
