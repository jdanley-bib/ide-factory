## MODIFIED Requirements

### Requirement: Check registry preview
The factory SHALL print a preview of registry entries for profile check kinds missing from `checks.json`. It SHALL infer a `unit` entry from a `package.json` test script only when `unit` is missing. For each missing kind it SHALL name the `checks add` command that registers it, and it SHALL list apart the kinds that block an open work item and the kinds that are only advisory. It SHALL exit non-zero only when a kind blocks an open work item. It SHALL NOT write `checks.json`, SHALL NOT replace an existing entry, and SHALL NOT run a check.

#### Scenario: Missing unit check is previewed
- **WHEN** a profile requires `unit`, `checks.json` has no `unit` entry, and `package.json` has a test script
- **THEN** the preview includes a `unit` entry
- **AND** `checks.json` is unchanged

#### Scenario: Existing entry is kept
- **WHEN** `checks.json` already maps `unit`
- **THEN** the preview does not replace that entry

#### Scenario: Preview does not execute
- **WHEN** the preview command runs
- **THEN** no registered check process starts

#### Scenario: Blocking kind
- **WHEN** an open work item requires a kind that `checks.json` does not map
- **THEN** the preview lists that kind as blocking with the item and the `checks add` command
- **AND** the exit code is non-zero

#### Scenario: Advisory kind only
- **WHEN** a profile names a kind with no registered command and every open item that would use it only has it as an inferred check
- **THEN** the preview lists the kind as advisory
- **AND** the exit code is zero

## ADDED Requirements

### Requirement: Register one check
`idefactory checks add <kind> --argv <part>...` SHALL add one entry to `checks.json` with the project working-directory policy and the default timeout and artifact list, validated by the same registry rules. It SHALL accept `--argv-file` and `--argv-json` as setup does, SHALL reject a shell command string, and SHALL refuse to replace an entry that already exists. It SHALL NOT change governance settings or the test decision.

#### Scenario: Add a new kind
- **WHEN** the user runs `idefactory checks add sast --argv semgrep --argv scan`
- **THEN** `checks.json` gains a `sast` entry with that argv
- **AND** every other entry and every governance setting is unchanged

#### Scenario: Existing entry is not replaced
- **WHEN** `checks.json` already maps `unit` and the user runs `idefactory checks add unit --argv npm --argv test`
- **THEN** the command fails and `checks.json` is unchanged

#### Scenario: Shell string refused
- **WHEN** the user passes one argument that contains whitespace as the whole command
- **THEN** the command fails with the setup message about shell strings and writes nothing
