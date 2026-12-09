# blocked-states Spec Delta

## ADDED Requirements

### Requirement: Scrap branch conflict is classified
`scrap-branch-in-use` SHALL be a documented code in the failure catalog with retry class `only-after-change`, so `idefactory scrap --delete-branch` failures when `factory/<change>` is checked out report a classified code, actor, retry class, and recovery guidance in both text and `--json` output.

#### Scenario: Branch in use error with json
- **WHEN** `idefactory scrap <change> --by alice --reason "restart" --confirm --delete-branch --json` fails because `factory/<change>` is checked out
- **THEN** stdout is one JSON object with invariant code `scrap-branch-in-use` and retry class `only-after-change`
