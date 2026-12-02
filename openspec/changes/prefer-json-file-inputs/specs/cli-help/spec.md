## MODIFIED Requirements

### Requirement: Setup help documents structured argv
The help for `setup` SHALL name the file form, the JSON array form, and the equals form of the argv input, and SHALL show the content of an argv file whose argv contains a flag that begins with `--` and a quoted expression containing `|`.

#### Scenario: Setup help names the structured form
- **WHEN** the user runs `idefactory help setup`
- **THEN** the output names the file form, the JSON array form, and the equals form
- **AND** it shows an argv file that holds `--filter` and a quoted expression containing `|`

#### Scenario: Machine-readable setup help
- **WHEN** the user runs `idefactory help setup --json`
- **THEN** the document lists the file flag and the JSON array flag alongside the repeated element flag

## ADDED Requirements

### Requirement: Help steers JSON input to files
The help for `attempt transition`, `attempt preflight`, `mcp ack`, and `setup` SHALL describe each inline JSON flag (`--evidence`, `--result`, `--argv-json`) as discouraged where a shell can remove its quotation marks, and SHALL name the file flag beside it. No help example SHALL pass inline JSON.

#### Scenario: Inline flag is discouraged
- **WHEN** the user reads help for any of the four commands
- **THEN** each inline JSON flag is described as discouraged and the matching file flag is named
- **AND** the flag is still listed as accepted

#### Scenario: Examples carry no inline JSON
- **WHEN** every example in every command's help is read
- **THEN** no example passes a value to `--evidence`, `--result`, or `--argv-json`

### Requirement: Generated commands avoid inline JSON
Text that the CLI prints for an agent or a person to run, including the work packet, a blocked-state recovery option, the MCP plan, and a setup hint or error, SHALL name the file flag for JSON input and SHALL NOT print a command that passes inline JSON.

#### Scenario: Work packet
- **WHEN** a work packet is rendered
- **THEN** it tells the agent to pass evidence with `--evidence-file` to a file outside the project
- **AND** it does not offer `--evidence` with inline JSON

#### Scenario: MCP plan acknowledgement
- **WHEN** a plan that binds a created id is rendered
- **THEN** its acknowledgement line uses `--result-file` and says what the file holds
- **AND** no line passes `--result` with inline JSON

#### Scenario: Blocked-state options
- **WHEN** a blocked-state report is built for any code
- **THEN** no option command passes inline JSON

#### Scenario: Setup hint
- **WHEN** setup reports a flag that needs a value
- **THEN** its hint names `--argv-file` and not an inline JSON command
