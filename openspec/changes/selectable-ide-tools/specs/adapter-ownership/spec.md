# Spec Delta

## ADDED Requirements

### Requirement: Retired files are removed only by a tools command
Init and upgrade SHALL NOT delete a generated adapter file. A file that a tools command stops generating SHALL be deleted only when it matches its recorded baseline and is not pinned. A file that was edited, pinned, or never written by the installer SHALL be kept, reported as preserved, and left in the manifest.

#### Scenario: Upgrade never deletes
- **WHEN** a manifest lists a file the current rendering no longer produces and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as no longer generated

#### Scenario: Pinned file kept
- **WHEN** a pinned file belongs to a tool that `tools remove` removes
- **THEN** the file is unchanged and reported as preserved

#### Scenario: Instruction section removed alone
- **WHEN** `tools remove claude` runs and `CLAUDE.md` holds project text and the marked factory section
- **THEN** only the marked section is removed and the project text is unchanged
