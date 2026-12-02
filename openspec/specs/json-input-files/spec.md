# json-input-files Specification

## Purpose

Defines how a command reads a JSON file named by a flag, so a file written by Windows PowerShell 5.1 works for every such flag, and states that the inline JSON flags they replace keep working.

## Requirements

### Requirement: JSON input files are decoded alike
Every flag that names a JSON input file SHALL read it as UTF-8, SHALL accept a leading UTF-8 byte-order mark, and SHALL decode UTF-16LE content that begins with a UTF-16LE byte-order mark. The flags are `--evidence-file`, `--result-file`, `--argv-file`, `--decisions-file`, `--snapshot`, `--threads-file`, and the `--file` of `verify import`. Windows PowerShell 5.1 writes both encodings.

#### Scenario: UTF-8 with a byte-order mark
- **WHEN** a command is given a JSON file for any listed flag and the file begins with a UTF-8 byte-order mark
- **THEN** the command reads the same value as it reads from the file without the mark

#### Scenario: UTF-16LE with a byte-order mark
- **WHEN** a command is given a JSON file for any listed flag and the file is UTF-16LE with a byte-order mark
- **THEN** the command reads the same value as it reads from the UTF-8 file with the same text

#### Scenario: Plain UTF-8
- **WHEN** the file is UTF-8 without a byte-order mark
- **THEN** the command reads it as it did before this requirement

### Requirement: Relative JSON input paths resolve from the working directory
A relative path given to any listed flag SHALL resolve from the current working directory, and the command SHALL NOT modify, move, or delete the file.

#### Scenario: Relative path
- **WHEN** a command is given a relative path and the file exists under the working directory
- **THEN** the command reads that file

#### Scenario: File is left in place
- **WHEN** a command that read a JSON input file succeeds or fails
- **THEN** the file still exists with its original bytes

### Requirement: Inline JSON flags are unchanged
`--evidence`, `--result`, and `--argv-json` SHALL keep accepting inline JSON with the validation, results, messages, and exit codes they had before, and SHALL keep their exclusivity with the matching file flag.

#### Scenario: Inline evidence
- **WHEN** a transition is run with `--evidence` and valid inline JSON
- **THEN** it behaves as it did before this requirement

#### Scenario: Inline ack result
- **WHEN** `mcp ack` is run with `--result` and valid inline JSON
- **THEN** it records the plan as it did before this requirement

#### Scenario: Inline argv
- **WHEN** `setup` is run with `--argv-json` and a valid JSON array
- **THEN** it stores that argv as it did before this requirement
