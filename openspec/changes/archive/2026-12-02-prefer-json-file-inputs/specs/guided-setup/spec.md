## MODIFIED Requirements

### Requirement: Flag-like argv elements are preserved
Setup SHALL bind a value that begins with `--` to the flag it was supplied with when the equals form is used. A flag that needs a value and receives none SHALL fail, naming the flag and the structured alternatives, and SHALL NOT store a placeholder value.

#### Scenario: Equals form keeps a leading double dash
- **WHEN** the human supplies the argv elements `dotnet`, `test` and, in the equals form, `--filter`
- **THEN** the registry maps the kind to `dotnet`, `test`, `--filter`

#### Scenario: Bare argv flag is refused
- **WHEN** an argv flag is followed by another flag instead of a value
- **THEN** setup exits non-zero naming the argv flag, the JSON array form, and the file form `--argv-file`
- **AND** no registry entry stores `true` or any other placeholder

## ADDED Requirements

### Requirement: Argv from a file
Setup SHALL accept `--argv-file <path>` after a `--map`, naming a file that holds the same JSON array of strings that `--argv-json` takes, and SHALL store it with the validation and exactness of `--argv-json`. The file SHALL be read as the other JSON input files are.

#### Scenario: Argv file is stored verbatim
- **WHEN** the file holds `["dotnet","test","--filter","Category=Unit | Category=Integration"]` and the human runs setup with `--map unit --argv-file` naming it
- **THEN** the registry maps `unit` to exactly those four strings

#### Scenario: File written by Windows PowerShell 5.1
- **WHEN** the file holds the same array in UTF-16LE with a byte-order mark
- **THEN** the registry maps the kind to the same four strings

#### Scenario: Malformed file is refused
- **WHEN** the file is missing, empty, not valid JSON, not an array, or holds a non-string or empty element
- **THEN** setup exits non-zero naming the file
- **AND** it writes no registry entry

#### Scenario: Setup does not change the file
- **WHEN** setup succeeds or fails with `--argv-file`
- **THEN** the named file still exists with its original bytes

### Requirement: One argv source for each map
For one `--map`, setup SHALL accept the argv from exactly one of repeated `--argv`, one `--argv-json`, or one `--argv-file`, and SHALL refuse any combination before it writes anything.

#### Scenario: File with repeated argv
- **WHEN** a `--map` is followed by both `--argv` and `--argv-file`
- **THEN** setup exits non-zero saying the sources cannot be combined
- **AND** it writes no registry entry

#### Scenario: File with inline JSON
- **WHEN** a `--map` is followed by both `--argv-json` and `--argv-file`
- **THEN** setup exits non-zero saying the sources cannot be combined

#### Scenario: File without a map
- **WHEN** `--argv-file` appears before any `--map`
- **THEN** setup exits non-zero saying `--argv-file` needs a preceding `--map`

### Requirement: Unparseable inline argv points at the file form
When `--argv-json` does not parse as JSON, setup SHALL fail with a message that keeps the value it was given and tells the human to put the array in a file and pass `--argv-file`.

#### Scenario: Quotes removed by the shell
- **WHEN** `--argv-json` holds `[dotnet,test]`
- **THEN** setup exits non-zero and the message names `--argv-file`
- **AND** it writes no registry entry
