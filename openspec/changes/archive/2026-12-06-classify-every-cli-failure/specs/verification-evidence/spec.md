## MODIFIED Requirements

### Requirement: Verification status report
`idefactory verify status <attemptId>` SHALL print, for each required check of the attempt, one state from `valid`, `stale`, `missing`, `failed`, or `untrusted`, with a reason. With `--json` it SHALL print one document with `schemaVersion` 1, `allValid`, and one entry per check. The command SHALL NOT write any file, SHALL NOT take the writer lease, and SHALL exit zero whether or not every check is valid. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Valid check is reported
- **WHEN** a required check has a valid record
- **THEN** its state is `valid` and `allValid` is true only if every required check is valid

#### Scenario: Stale check names the reason
- **WHEN** a required check's only record is stale because of a product change
- **THEN** its state is `stale` and the reason names the changed path

#### Scenario: Missing and failed checks
- **WHEN** a required check has no record
- **THEN** its state is `missing`
- **AND WHEN** a required check's newest record exited non-zero and no record is valid
- **THEN** its state is `failed`

#### Scenario: Untrusted record
- **WHEN** a required check's newest record names a different attempt or command digest
- **THEN** its state is `untrusted`

#### Scenario: Status does not fail the command
- **WHEN** at least one required check is not valid
- **THEN** the command exits zero and `allValid` is false

#### Scenario: Status writes nothing
- **WHEN** `verify status` runs successfully on an attempt
- **THEN** no file under the project changes

### Requirement: Reds can be listed
`idefactory red list <attemptId>` SHALL print every red in the history for every kind with its digest, order, and time. For each it SHALL state whether it is the current red, whether an exception references its digest, and what satisfies red for that kind. With `--json` it SHALL print one JSON document with `schemaVersion` 1. It SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: List after an invalidation and a later red
- **WHEN** an attempt has an invalidated red and a later failing red for `unit`
- **THEN** the list shows both with their digests
- **AND** it marks the first as referenced by the waiver and the second as current

#### Scenario: Read-only
- **WHEN** `red list` runs successfully
- **THEN** no file in the project changes

### Requirement: Register one check
`idefactory checks add <kind> --argv <part>...` SHALL add one entry to `checks.json` with the project working-directory policy and the default timeout and artifact list, validated by the same registry rules. It SHALL accept `--argv-file` and `--argv-json` as setup does, SHALL reject a shell command string, and SHALL refuse to replace an entry that already exists. It SHALL NOT change governance settings or the test decision. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Add a new kind
- **WHEN** the user runs `idefactory checks add sast --argv semgrep --argv scan`
- **THEN** `checks.json` gains a `sast` entry with that argv
- **AND** every other entry and every governance setting is unchanged

#### Scenario: Existing entry is not replaced
- **WHEN** `checks.json` already maps `unit` and the user runs `idefactory checks add unit --argv npm --argv test`
- **THEN** the command fails and `checks.json` is unchanged

#### Scenario: Shell string refused
- **WHEN** the user passes one argument that contains whitespace as the whole command
- **THEN** the command fails with the setup message about shell strings and writes no operational state
