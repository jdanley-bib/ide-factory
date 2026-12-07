## MODIFIED Requirements

### Requirement: Unmodified files are replaced
For each generated adapter file, upgrade SHALL write the new rendering when the local file matches the recorded baseline, and SHALL write nothing when the local file already matches the new rendering. A missing file SHALL be created. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Template changed upstream
- **WHEN** a local generated file matches its recorded digest and the factory template for it changed
- **THEN** upgrade replaces the file with the new rendering
- **AND** the manifest records the new digest

#### Scenario: Template unchanged
- **WHEN** a local generated file matches its recorded digest and the template did not change
- **THEN** upgrade leaves the file byte-for-byte unchanged

#### Scenario: File deleted locally
- **WHEN** a generated file is missing and it is not pinned
- **THEN** upgrade creates it from the current rendering

### Requirement: No partial destructive update
Init and upgrade SHALL compute the full plan before writing, SHALL write each replaced file atomically, and SHALL NOT delete a file or overwrite local bytes except for a file classified as unmodified or an explicitly forced file. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Plan before write
- **WHEN** the plan contains a malformed instruction-file marker pair
- **THEN** nothing is written for that file
- **AND** the other planned files are applied

#### Scenario: Unrelated files
- **WHEN** a project has its own skill, command, or rule next to the generated ones and upgrade runs
- **THEN** those files are byte-for-byte unchanged

### Requirement: Preview without writing
Init and upgrade SHALL accept `--dry-run`, which prints the plan per file as create, update, current, preserved, pinned, or orphan, and writes nothing, including the manifest, the ledger, and `.factory/upgrade/`. `--json` SHALL print the same plan as one JSON document. The exit code SHALL follow the same rule as a real run. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Dry run
- **WHEN** upgrade runs with `--dry-run` and one file was edited while its template changed
- **THEN** the report marks that file preserved
- **AND** operational files, the manifest, and the ledger are byte-for-byte unchanged; a non-zero exit in an initialized project appends the classified failure event when available
- **AND** the exit code is 3

#### Scenario: Dry run needs no writer lease
- **WHEN** another process holds the writer lease and upgrade runs with `--dry-run`
- **THEN** the dry run completes

#### Scenario: JSON report
- **WHEN** upgrade runs with `--json`
- **THEN** the output is one JSON document with a status and a digest for each generated path

### Requirement: Explicit forced replacement
`--force` SHALL replace every preserved file and `--replace <path>` SHALL replace one preserved or modified file. Each replaced file SHALL first be copied to `.factory/upgrade/<run>/backups/` and the manifest SHALL record the new digest. A pinned or malformed file SHALL NOT be replaced by either option. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Replace one file
- **WHEN** two files are preserved and upgrade runs with `--replace` for one of them
- **THEN** that file matches the new rendering
- **AND** its previous content is in the backups directory
- **AND** the other file is still preserved

#### Scenario: Reset a modified file
- **WHEN** a file was edited with no upstream change and upgrade runs with `--replace` for it
- **THEN** the file matches the current rendering and its previous content is in the backups directory

#### Scenario: Path that is not generated
- **WHEN** `--replace` names a path that the factory does not generate
- **THEN** the command fails and no operational state changes

#### Scenario: Force all
- **WHEN** upgrade runs with `--force`
- **THEN** every preserved file is replaced after a backup
- **AND** the exit code is 0

#### Scenario: Force given a value
- **WHEN** `--force` is followed by a path argument
- **THEN** the command fails with a message that names `--replace <path>` and `--path`
- **AND** no operational state changes

### Requirement: Init and upgrade share one planner
`idefactory init` in a directory that already has generated files SHALL classify them exactly as upgrade does, and both commands SHALL print the same per-file report. A repeated run with no template or extension change SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Re-init after an edit
- **WHEN** a generated file was edited and init runs again
- **THEN** the file is unchanged and reported as preserved

#### Scenario: Idempotent run
- **WHEN** upgrade runs twice in a row with no changes in between
- **THEN** the second run changes no file and reports every file as current
- **AND** the manifest is byte-for-byte unchanged

#### Scenario: Same result for every adapter
- **WHEN** the same template changes and upgrade runs on a pristine install
- **THEN** the Cursor, Claude Code, GitHub Copilot, Cline, and agents copies all carry the new wording

### Requirement: Replacing or pinning custom governance is explicit

Custom governance SHALL be replaced only by `upgrade --replace .factory/governance.md`, which keeps a backup of the previous content, and SHALL be left alone when pinned. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Explicit replacement
- **WHEN** upgrade runs with `--replace .factory/governance.md` on a preserved governance file
- **THEN** the file matches the current rendering
- **AND** a backup of the previous content exists

#### Scenario: Pinned governance file
- **WHEN** `.factory/governance.md` is pinned and upgrade runs
- **THEN** the file is unchanged

#### Scenario: Preview
- **WHEN** upgrade runs with `--dry-run`
- **THEN** the plan lists the governance file's status and no operational state changes
