## MODIFIED Requirements

### Requirement: JSON status is read-only
`idefactory status --json` SHALL print one JSON object to stdout and SHALL NOT create or modify any file. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Status document
- **WHEN** status runs with `--json` on an installed factory
- **THEN** stdout is a JSON object whose `schemaVersion` is 1
- **AND** no file under `.factory/` is created or modified

#### Scenario: Text status remains
- **WHEN** status runs without `--json`
- **THEN** stdout is the existing text report
