# Spec Delta: factory-read-model

## ADDED Requirements

### Requirement: Status exposes slice coverage and ready queue
`idefactory status --json` SHALL include `sliceCoverage` (`total`, `withSlice`, `withDemo`, `withoutDemo`) and a priority-ordered `readyQueue` array whose entries contain only `change`, `task`, `priority`, `hasDemo`, and `riskTier`, keeping `schemaVersion: 1` and remaining strictly read-only. It SHALL NOT include free-text outcome or demo prose, approval notes, check logs, environment values, or secrets.

#### Scenario: Status reports slice coverage and priority order
- **WHEN** `idefactory status --json` runs on a factory with two ready items where task `1.2` has priority `10` with a demo and task `1.1` has priority `2` without a demo
- **THEN** `sliceCoverage` reports `total: 2`, `withDemo: 1`, and `withoutDemo: 1`
- **AND** `readyQueue` lists `1.2` before `1.1` with only `change`, `task`, `priority`, `hasDemo`, and `riskTier`
- **AND** no file under `.factory/` is created or modified

#### Scenario: Free-text slice fields stay out of status
- **WHEN** a work item's `slice.outcome` or `slice.demo` contains a secret-like string
- **THEN** `idefactory status --json` does not include that string
