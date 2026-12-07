# guided-setup Specification

## Purpose
Records the project's test command and governance mode before the factory builds anything, either by asking in a terminal or by accepting answers the human already confirmed.

## Requirements

### Requirement: Terminal setup questions
When standard input is a terminal and the invocation omits the test decision or the governance mode, `idefactory setup` SHALL ask for the missing answers and SHALL write no config until both are answered.

#### Scenario: Both questions are asked
- **WHEN** setup runs in a terminal with neither a test decision nor a governance mode
- **THEN** it asks for the test command and for lightweight or strict governance
- **AND** it writes no check registry entry and no governance mode before both answers exist

### Requirement: Non-interactive setup does not guess
When standard input is not a terminal and the test decision or the governance mode is missing, `idefactory setup` SHALL write nothing, SHALL exit non-zero, and SHALL print the missing answer together with a command that supplies it. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Missing answers without a terminal
- **WHEN** setup runs without a terminal and omits the governance mode
- **THEN** it writes no config
- **AND** the exit code is non-zero
- **AND** the output names the missing governance mode and a command that supplies it

### Requirement: Stored test command is an argv
A confirmed test command SHALL be stored as a non-empty argv array under the check kind, with every element exactly as the human supplied it. Setup SHALL reject a shell command string, meaning an argv of exactly one element that contains whitespace, and SHALL write no registry entry for that kind.

#### Scenario: Shell string is rejected
- **WHEN** the confirmed test command is a single shell string
- **THEN** setup writes no argv for that kind
- **AND** the exit code is non-zero

#### Scenario: Argv is stored
- **WHEN** the human confirms the argv `dotnet`, `test` for kind `unit`
- **THEN** the check registry maps `unit` to that argv array

#### Scenario: Later elements may contain whitespace
- **WHEN** the human supplies the argv `dotnet`, `test`, `--filter`, `Category=Unit | Category=Integration`
- **THEN** the registry maps the kind to those four elements unchanged

### Requirement: Recognized stack proposes a command
Setup SHALL propose one fixed argv for each recognized project manifest and SHALL write that argv only after the human accepts it or the invocation names that same argv.

#### Scenario: .NET project
- **WHEN** the project contains a `.sln` or `.csproj` and no other recognized stack
- **THEN** setup proposes the argv `dotnet`, `test`

#### Scenario: Node test script
- **WHEN** `package.json` has a non-empty `scripts.test` and no other recognized stack
- **THEN** setup proposes the argv `npm`, `test`

#### Scenario: Python tests
- **WHEN** the project contains `pyproject.toml`, `pytest.ini`, or `tox.ini` and no other recognized stack
- **THEN** setup proposes the argv `pytest`

#### Scenario: Go module
- **WHEN** the project contains `go.mod` and no other recognized stack
- **THEN** setup proposes the argv `go`, `test`, `./...`

#### Scenario: Rust package
- **WHEN** the project contains `Cargo.toml` and no other recognized stack
- **THEN** setup proposes the argv `cargo`, `test`

#### Scenario: Maven project
- **WHEN** the project contains `pom.xml` and no other recognized stack
- **THEN** setup proposes the argv `mvn`, `test`

#### Scenario: Gradle project
- **WHEN** the project contains `build.gradle` or `build.gradle.kts` and no other recognized stack
- **THEN** setup proposes the argv `gradle`, `test`

#### Scenario: RSpec project
- **WHEN** the Gemfile declares RSpec and no other recognized stack
- **THEN** setup proposes the argv `bundle`, `exec`, `rspec`

#### Scenario: PHPUnit project
- **WHEN** `composer.json` declares PHPUnit and no other recognized stack
- **THEN** setup proposes the argv `vendor/bin/phpunit`

### Requirement: One check kind per kept stack
When more than one stack is recognized, setup SHALL propose one kind per stack in this order: .NET, Node, Python, Go, Rust, Maven, Gradle, Ruby, PHP. The human SHALL name which kept stack is `unit`. When they do not name one, setup SHALL use the first kept stack in that order. Each other kept stack SHALL be recorded as `unit-` plus that stack's id (`dotnet`, `node`, `python`, `go`, `rust`, `maven`, `gradle`, `ruby`, or `php`). Setup SHALL NOT write a kind the human drops.

#### Scenario: .NET and Node default
- **WHEN** the project contains a `.csproj` and a `package.json` test script, the human keeps both, and does not name a unit stack
- **THEN** `unit` maps to `dotnet`, `test`
- **AND** `unit-node` maps to `npm`, `test`

#### Scenario: Human names the unit stack
- **WHEN** both stacks are kept and the human names Node as `unit`
- **THEN** `unit` maps to `npm`, `test`
- **AND** `unit-dotnet` maps to `dotnet`, `test`

#### Scenario: Dropped stack is not written
- **WHEN** two stacks are recognized and the human keeps only the second
- **THEN** the registry contains `unit` for the kept stack
- **AND** it contains no kind for the dropped stack

### Requirement: Unrecognized stack asks
When no stack is recognized, setup SHALL NOT invent an argv. It SHALL ask for one when a terminal is available, and SHALL refuse to finish when no argv and no explicit no-test decision is given.

#### Scenario: Unknown project
- **WHEN** the project has no recognized manifest
- **THEN** setup does not write a `unit` argv on its own

### Requirement: Lightweight governance
When the human selects lightweight governance, setup SHALL set the governance policy version to 1 and SHALL NOT write a principal verifier.

#### Scenario: Lightweight selection
- **WHEN** setup completes with governance mode lightweight and a confirmed test argv
- **THEN** `.factory/config.json` records policy version 1
- **AND** it contains no principal verifier

### Requirement: Strict governance
When the human selects strict governance, setup SHALL require a non-empty verifier argv, SHALL set the governance policy version to 2, and SHALL store that verifier argv. If the verifier argv is missing, setup SHALL write no governance change. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Strict selection stores the verifier
- **WHEN** setup completes with governance mode strict, a confirmed test argv, and verifier argv `node`, `scripts/verify-principal.mjs`
- **THEN** the config records policy version 2
- **AND** the principal verifier argv is `node`, `scripts/verify-principal.mjs`

#### Scenario: Strict without a verifier writes nothing
- **WHEN** governance mode is strict and no verifier argv is given
- **THEN** setup writes no policy version change
- **AND** the exit code is non-zero

### Requirement: Explicit no-test decision
The human SHALL be able to record that the project has no test command. That decision SHALL leave no `unit` argv and SHALL count as the test decision.

#### Scenario: No test command
- **WHEN** the human records that there is no test command and selects lightweight governance
- **THEN** the registry has no `unit` argv
- **AND** the project records an explicit no-test decision

### Requirement: Confirmed replacement
A later setup SHALL replace only the check kinds and governance fields the human confirms, and SHALL leave every other registry kind and unrelated config field unchanged.

#### Scenario: Replace a placeholder unit command
- **WHEN** `unit` already maps to `npm`, `test` and the human confirms `dotnet`, `test`
- **THEN** `unit` maps to `dotnet`, `test`
- **AND** every other check kind is unchanged

### Requirement: Init and upgrade do not prompt
`idefactory init` and `idefactory upgrade` SHALL NOT read setup answers from the terminal. When the test decision is missing, or the policy version is 2 and the verifier argv is missing, the command SHALL print that gap, SHALL exit zero, and SHALL NOT rewrite an existing check registry or decisions log to fill the gap.

#### Scenario: Init prints the gap
- **WHEN** init creates a new factory install
- **THEN** it prints that the test decision is missing
- **AND** it exits zero
- **AND** it does not ask a question

#### Scenario: Upgrade does not fill the registry
- **WHEN** upgrade runs and `unit` has no argv
- **THEN** the check registry is unchanged
- **AND** the output names the missing test decision

### Requirement: Structured argv input
Setup SHALL accept a check kind's argv as one JSON array of strings, and SHALL store it element for element without splitting, trimming, or re-quoting. A value that is not an array of non-empty strings SHALL be refused with a message that names the value, and nothing SHALL be written.

#### Scenario: JSON array is stored verbatim
- **WHEN** the human runs setup with the kind `unit` and the JSON array `["dotnet","test","--filter","A|B"]`
- **THEN** the registry maps `unit` to exactly those four strings

#### Scenario: Malformed JSON is refused
- **WHEN** the JSON value is not valid JSON, is not an array, or holds a non-string or empty element
- **THEN** setup exits non-zero naming the value
- **AND** it writes no registry entry

### Requirement: Flag-like argv elements are preserved
Setup SHALL bind a value that begins with `--` to the flag it was supplied with when the equals form is used. A flag that needs a value and receives none SHALL fail, naming the flag and the structured alternatives, and SHALL NOT store a placeholder value.

#### Scenario: Equals form keeps a leading double dash
- **WHEN** the human supplies the argv elements `dotnet`, `test` and, in the equals form, `--filter`
- **THEN** the registry maps the kind to `dotnet`, `test`, `--filter`

#### Scenario: Bare argv flag is refused
- **WHEN** an argv flag is followed by another flag instead of a value
- **THEN** setup exits non-zero naming the argv flag, the JSON array form, and the file form `--argv-file`
- **AND** no registry entry stores `true` or any other placeholder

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

### Requirement: Registered argv is visible exactly
The registry preview and the status report SHALL print each registered argv as a JSON array, so the stored command can be compared character for character with the intended one.

#### Scenario: Preview shows the JSON array
- **WHEN** the registry maps `unit` to `dotnet`, `test`, `--filter`, `A | B`
- **THEN** the preview and the status report show `["dotnet","test","--filter","A | B"]` for `unit`

### Requirement: Run checks setup first
`run` and `next` SHALL check setup readiness before opening a session or running a baseline. When a test decision is missing, or a principal verifier is missing under policy version 2, they SHALL stop with a blocked report with invariant `setup-incomplete`, SHALL NOT create a session, SHALL NOT consume an agent step, and SHALL name every gap. The check SHALL apply only inside a factory project.

#### Scenario: Missing test decision
- **WHEN** `run` starts in a factory project with no recorded test decision
- **THEN** it stops with invariant `setup-incomplete`
- **AND** no session file is created

#### Scenario: Both gaps
- **WHEN** the test decision and the principal verifier are both missing under policy version 2
- **THEN** the report names both gaps

#### Scenario: Decision recorded
- **WHEN** a test decision exists and policy gaps are absent
- **THEN** `run` proceeds exactly as before

#### Scenario: Outside a factory project
- **WHEN** `run` starts where `.factory/` does not exist
- **THEN** it fails with its existing error and not with `setup-incomplete`
