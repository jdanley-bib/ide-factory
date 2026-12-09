# cli-help Spec Delta

## ADDED Requirements

### Requirement: Scrap command help is targeted and machine-readable
`idefactory help scrap`, `idefactory scrap --help`, and `idefactory help scrap --json` SHALL print targeted help for `scrap` naming the `<change>` argument, the flags `--dry-run`, `--confirm`, `--by`, `--reason`, `--delete-branch`, `--principal-provider`, `--principal-subject`, `--json`, and `--path`, its mutating effect (with `--dry-run` noted as read-only), its `human` authority level, and examples.

#### Scenario: Scrap help in text and JSON
- **WHEN** the user runs `idefactory help scrap` and `idefactory help scrap --json`
- **THEN** both list `--dry-run`, `--confirm`, `--by`, `--reason`, and `--delete-branch`
- **AND** the JSON output has `schemaVersion: 1` and lists `scrap` as a writing command
