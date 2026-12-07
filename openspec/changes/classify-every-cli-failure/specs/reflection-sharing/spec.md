## MODIFIED Requirements

### Requirement: Dry run
`reflect submit --dry-run` SHALL print each issue or comment it would make and SHALL send nothing, write nothing, and call no network. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Dry run
- **WHEN** `reflect submit --dry-run` runs with two warranted findings
- **THEN** it prints two planned actions and the findings are unchanged
