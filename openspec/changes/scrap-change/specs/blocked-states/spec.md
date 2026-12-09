# blocked-states Spec Delta

## ADDED Requirements

### Requirement: Scrap branch conflict is classified
`scrap-branch-in-use` SHALL be a documented code in the failure catalog with retry class `only-after-change`, so `idefactory scrap --delete-branch` failures when `factory/<change>` is checked out report a classified code, actor, retry class, and recovery guidance in both text and `--json` output.

#### Scenario: Branch in use error with json
- **WHEN** `idefactory scrap <change> --by alice --reason "restart" --confirm --delete-branch --json` fails because `factory/<change>` is checked out
- **THEN** stdout is one JSON object with invariant code `scrap-branch-in-use` and retry class `only-after-change`

### Requirement: Retained scrapped branch stop
The `scrapped-branch-present` stop SHALL be documented in the blocked-state table and failure catalog with retry class `only-after-change`, actor `human`, and level `human`. Its recovery option SHALL be `clear-scrapped-branch` (authority `human`, `supported: false`), instructing a person to delete or rename `factory/<change>` before restarting `<change>`.

#### Scenario: Retained scrapped branch report
- **WHEN** a `scrapped-branch-present` report is built for a change whose retained local `factory/<change>` branch still exists
- **THEN** the actor and level are `human` and the retry class is `only-after-change`
- **AND** the report names `clear-scrapped-branch` with delete or rename remediation for `factory/<change>`

#### Scenario: Live resolution after branch deletion or rename
- **WHEN** an open `scrapped-branch-present` stop exists and a human deletes or renames `factory/<change>` before running `sync-tasks`, `run`, or `board claim`
- **THEN** the open stop is marked resolved with resolution kind `branch-cleared`
