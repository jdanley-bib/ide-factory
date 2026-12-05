## ADDED Requirements

### Requirement: Checks help
Help SHALL document `idefactory checks add` with its argv forms and its refusal to replace an entry, and SHALL state that `idefactory checks preview` is read-only, separates blocking from advisory kinds, and exits non-zero when a kind blocks an open work item. Global help SHALL list `checks add` in the same usage line as its command help.

#### Scenario: Checks add help
- **WHEN** the user runs `idefactory help checks add`
- **THEN** the output names `--argv`, `--argv-file`, and `--argv-json`
- **AND** it says an existing entry is not replaced

#### Scenario: Checks preview help
- **WHEN** the user runs `idefactory help checks preview`
- **THEN** the output says it is read-only and names the blocking and advisory lists and the non-zero exit

#### Scenario: Usage lines agree
- **WHEN** global help and `idefactory help checks add` are both printed
- **THEN** the usage line for `checks add` is the same in both
