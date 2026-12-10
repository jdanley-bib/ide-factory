# cli-help Specification

## Purpose
Lets an agent or a person learn how to use each factory command, its evidence schema, and its lifecycle rules from the CLI itself, in text or as structured data, without reading the CLI source.

## Requirements

### Requirement: Command help is targeted
`idefactory help <command...>`, `idefactory <command...> --help`, and `idefactory <command...> -h` SHALL print help for that command: its usage line, arguments, flags, whether it writes project state, and at least one example. The help SHALL name only arguments and flags the command accepts.

#### Scenario: Subcommand help by topic
- **WHEN** the user runs `idefactory help attempt transition`
- **THEN** the output shows the usage line for `attempt transition`
- **AND** it names `--evidence` and `--evidence-file` and says to give only one
- **AND** it does not print the global usage list

#### Scenario: Subcommand help by flag
- **WHEN** the user runs `idefactory attempt transition --help`
- **THEN** the output matches `idefactory help attempt transition`

#### Scenario: Short flag
- **WHEN** the user runs `idefactory verify run -h`
- **THEN** the output matches `idefactory help verify run`

#### Scenario: A token after the help flag is kept
- **WHEN** the user runs `idefactory --help attempt transition`
- **THEN** the output matches `idefactory help attempt transition`

#### Scenario: Effects are stated
- **WHEN** the user reads help for `verify run` and for `attempt show`
- **THEN** the `verify run` help says the command writes project state
- **AND** the `attempt show` help says the command is read-only

### Requirement: Command groups list their subcommands
Help for a command group SHALL list each subcommand with a one-line summary. The groups are `attempt`, `verify`, `red`, `pr`, `adapters`, `ci`, and `lockout`.

#### Scenario: Group help
- **WHEN** the user runs `idefactory help attempt`
- **THEN** the output lists `start`, `transition`, and `show` with a summary for each

### Requirement: Global help is unchanged
`idefactory help`, `idefactory --help`, and `idefactory` with no command SHALL keep printing the existing global usage text. A `--help` flag on a command the CLI does not know SHALL keep printing that text and exit zero.

#### Scenario: Global help text
- **WHEN** the user runs `idefactory help` or `idefactory --help`
- **THEN** the output is the global usage text, including every command line it lists today

#### Scenario: Unknown command with the help flag
- **WHEN** the user runs `idefactory frobnicate --help`
- **THEN** the output is the global usage text
- **AND** the exit code is zero

### Requirement: Unknown help topic fails
`idefactory help <topic>` for a topic that is not a command SHALL exit non-zero, write to stderr, and list the known commands.

#### Scenario: Misspelled topic
- **WHEN** the user runs `idefactory help attempt transitoin`
- **THEN** the exit code is non-zero
- **AND** stderr names the unknown topic and lists the commands under `attempt`

### Requirement: Help is read-only
Successful help SHALL NOT write any file, SHALL NOT take the writer lease, SHALL NOT require a project directory or an initialized project, and SHALL work while a HALT file exists. A failed help request in an initialized project SHALL record its classified command error; outside an initialized project it SHALL NOT create project state.

#### Scenario: No project
- **WHEN** the user runs `idefactory help attempt transition` in a directory that is not a factory project
- **THEN** the help prints and the exit code is zero
- **AND** no file or directory is created

#### Scenario: HALT present
- **WHEN** a HALT file exists and the user runs `idefactory help verify run`
- **THEN** the help prints and the exit code is zero

#### Scenario: Project state is untouched
- **WHEN** the user runs help for every command in an initialized project
- **THEN** no file under the project changes

#### Scenario: Unknown help outside a project
- **WHEN** an unknown help topic fails outside an initialized project
- **THEN** the error is classified and no project file or directory is created

### Requirement: Attempt lifecycle help
Help for `attempt transition` SHALL list every attempt state, the states each one may move to, the evidence keys the command accepts with their types, and what must hold to enter each state that has a precondition. The states, transitions, and evidence keys SHALL come from the definitions the command enforces.

#### Scenario: States and transitions
- **WHEN** the user reads help for `attempt transition`
- **THEN** every state and every allowed transition the command enforces is listed
- **AND** a transition the command refuses is not listed

#### Scenario: Evidence keys and types
- **WHEN** the user reads help for `attempt transition`
- **THEN** each accepted evidence key is listed with its type
- **AND** an evidence key the command rejects is not listed

#### Scenario: Preconditions
- **WHEN** the user reads help for `attempt transition`
- **THEN** it states that entering `awaiting-review` requires passing check evidence for every required check
- **AND** it states that entering `accepted` requires a reviewer id

### Requirement: Machine-readable help
With `--json`, help SHALL print one JSON document to stdout with `schemaVersion` set to 1. For a command it SHALL carry the command name, summary, usage, effects, arguments, flags, and examples. For a group it SHALL carry the subcommands. For `attempt transition` it SHALL also carry the lifecycle.

#### Scenario: Command document
- **WHEN** the user runs `idefactory help verify run --json`
- **THEN** stdout parses as one JSON object with `schemaVersion` 1
- **AND** it lists `--check` as a required flag and `--red` as an optional flag

#### Scenario: Command list
- **WHEN** the user runs `idefactory help --json`
- **THEN** stdout parses as one JSON object listing every command with its summary and usage

#### Scenario: Lifecycle document
- **WHEN** the user runs `idefactory help attempt transition --json`
- **THEN** the document lists the states, the allowed transitions, the evidence keys with types, and the preconditions

### Requirement: Help matches the CLI
Every command the CLI dispatches SHALL have help. Every flag named in a command's help SHALL be a flag the command accepts, and every usage line in the global help SHALL match a command's help.

#### Scenario: Every command has help
- **WHEN** the list of dispatched commands is compared with the commands that have help
- **THEN** no dispatched command lacks help

#### Scenario: Documented flags are accepted
- **WHEN** a flag named in any command's help is checked against what that command accepts
- **THEN** the command accepts it

### Requirement: Lockout errors match help
The usage text in every lockout error SHALL match the usage of the corresponding lockout help entry, including every required flag.

#### Scenario: Usage names every required flag
- **WHEN** lockout create fails because a required flag is missing or malformed
- **THEN** the usage text in the error equals the usage in `idefactory help lockout create`
- **AND** it names `--reviewer`

#### Scenario: Unknown lockout subcommand
- **WHEN** `idefactory lockout bogus` runs
- **THEN** the error lists the usage of both `lockout create` and `lockout resolve` as shown in their help entries

### Requirement: Setup help documents structured argv
The help for `setup` SHALL name the file form, the JSON array form, and the equals form of the argv input, and SHALL show the content of an argv file whose argv contains a flag that begins with `--` and a quoted expression containing `|`.

#### Scenario: Setup help names the structured form
- **WHEN** the user runs `idefactory help setup`
- **THEN** the output names the file form, the JSON array form, and the equals form
- **AND** it shows an argv file that holds `--filter` and a quoted expression containing `|`

#### Scenario: Machine-readable setup help
- **WHEN** the user runs `idefactory help setup --json`
- **THEN** the document lists the file flag and the JSON array flag alongside the repeated element flag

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
Text that the CLI prints for an agent or a person to run, including the work packet, a blocked-state recovery option, the MCP plan, and a setup hint or error, SHALL prefer zero-JSON intent commands for routine attempt transitions, SHALL name the file flag for any command that still takes JSON input, and SHALL NOT print a command that passes inline JSON.

#### Scenario: Work packet
- **WHEN** a work packet is rendered
- **THEN** it tells the agent to advance the attempt with `idefactory attempt ready` and `idefactory attempt handoff`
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

### Requirement: Authorization help
Help SHALL document `idefactory authorize` and `idefactory revoke`, state that `authorize` is read-only and never performs the action, and list the closed set of `reason` values. The global usage text SHALL stay unchanged, and both commands SHALL be reachable through `help <command>` and `help --json`.

#### Scenario: Authorize help
- **WHEN** the user runs `idefactory help authorize`
- **THEN** the output says the command is read-only and lists every reason value

#### Scenario: Revoke help
- **WHEN** the user runs `idefactory help revoke`
- **THEN** the output says the original record is left unchanged

#### Scenario: Global help unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Blocked-state help
Help for `run`, `next`, `complete`, `attempt transition`, and `sync-tasks` SHALL document `--json`. The `run` help SHALL also describe each report field, the actors, the retry classes, and the durable record path. The global usage text SHALL stay unchanged.

#### Scenario: Run help names json
- **WHEN** the user runs `idefactory help run`
- **THEN** the output documents `--json` and says exit codes do not change

#### Scenario: Run help describes the report
- **WHEN** the user runs `idefactory help run`
- **THEN** the output lists the actors, the retry classes, and the record path

#### Scenario: Global help unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Attempt ownership help
`idefactory help attempt repoint` SHALL describe the preview and apply forms, the plan digest, the decision flags, the identity rule, and that evidence is never edited. `idefactory help attempt start` SHALL state that a live attempt with evidence blocks a second start and that an empty live attempt is reused. The global usage text SHALL NOT change.

#### Scenario: Repoint help
- **WHEN** the user runs `idefactory help attempt repoint`
- **THEN** the output shows the `--plan-digest`, `--decided-by`, and `--reason` flags and says no attempt evidence is modified

#### Scenario: Start help
- **WHEN** the user runs `idefactory attempt start --help`
- **THEN** the output states the active-attempt guard and the reuse of an empty attempt

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: New-run help
`idefactory help run` SHALL describe `--new-run` as opening a new session after a budget stop or `retry-cap`, limited by `run.maxNewRuns`, and SHALL state that condition stops clear without it. The global usage text SHALL NOT change.

#### Scenario: Run help names the cap
- **WHEN** the user runs `idefactory help run`
- **THEN** the output describes `--new-run`, `run.maxNewRuns`, and that `vacuous-red` clears on the next run

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Red invalidation help
`idefactory help red invalidate` SHALL describe the flags, the two classes, that the command grants nothing, the per-kind limit, and that a human waiver remains for a kind that cannot be satisfied. The global usage text SHALL NOT change.

#### Scenario: Invalidate help
- **WHEN** the user runs `idefactory help red invalidate`
- **THEN** the output names `--class`, `post-implementation`, `wrong-failure`, and the limit of two per kind

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Authority help
Help for each gated command SHALL state its authority level and enforcement label from the authority table in one line. The `run` help SHALL define the three levels and the three enforcement labels. The global usage text SHALL NOT change.

#### Scenario: Waive help
- **WHEN** the user runs `idefactory help red waive`
- **THEN** the output states level `independent` and the enforcement label

#### Scenario: Run help defines levels
- **WHEN** the user runs `idefactory help run`
- **THEN** the output defines `agent`, `independent`, `human`, `none`, `identity`, and `principal`

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Autonomy report help
`idefactory help autonomy report` SHALL describe `decisions`, `unrecordedStops`, `measurementComplete`, `eventsRead`, `noStopEvents`, the deprecated `noEvents` alias, and that `routineClean` needs a complete measurement. The global usage text SHALL NOT change.

#### Scenario: Help names the fields
- **WHEN** the user runs `idefactory help autonomy report`
- **THEN** the output names `unrecordedStops`, `measurementComplete`, and `noStopEvents`

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Requirements help marks red optional
Help SHALL document `idefactory requirements`, its `--json` form, its read-only effect, and the meaning of each field, and SHALL describe `redKinds` as the kinds for which a red may optionally be recorded. The text output SHALL label that line as optional. The attempt lifecycle help SHALL NOT list a red among the preconditions for `verifying` or `awaiting-review`.

#### Scenario: Requirements help
- **WHEN** the user runs `idefactory help requirements`
- **THEN** the output says the command is read-only and names the check sources, the red kinds as optional, the human decisions, and the problems

#### Scenario: Requirements text output
- **WHEN** the user runs `idefactory requirements <change> <task>`
- **THEN** the text has no `Red required for` line
- **AND** it labels the red kinds as ones a red may be recorded for

#### Scenario: Lifecycle names no red
- **WHEN** the user runs `idefactory help attempt transition`
- **THEN** the preconditions for `verifying` and `awaiting-review` name no red, exception, or method

### Requirement: Security stage help
Help for `attempt transition` SHALL state that entering `security-checking` is allowed only for work that requires the security stage, and that leaving it with `rejected` needs verdict `REJECT` and a `securityReviewerId` that differs from the implementer. It SHALL NOT say that rejection is only for security-stage work.

#### Scenario: Entry and rejection preconditions
- **WHEN** the user reads help for `attempt transition`
- **THEN** it states the entry rule for `security-checking`
- **AND** it states the verdict and reviewer identity needed to leave it with `rejected`

#### Scenario: Abandoned is not a target
- **WHEN** the user reads help for `attempt transition`
- **THEN** `abandoned` is listed as a state with no allowed transition out
- **AND** no state lists `abandoned` as a transition target
- **AND** the help names `attempt abandon` as the way to reach it

### Requirement: Attempt abandon help
`idefactory help attempt abandon` SHALL describe `--by` and `--reason`, the states it accepts, that all evidence is kept, that it grants no verdict, and that it is refused for the implementer, while HALT or a lockout is active, and at the retry cap. It SHALL state its level `independent` and enforcement label from the authority table. The global usage text SHALL NOT change.

#### Scenario: Abandon help
- **WHEN** the user runs `idefactory help attempt abandon`
- **THEN** the output shows the flags, the refusals, and that no evidence is deleted
- **AND** it states level `independent` and the enforcement label

#### Scenario: Group lists the subcommand
- **WHEN** the user runs `idefactory help attempt`
- **THEN** `attempt abandon` is listed with the other subcommands

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Lockout resolve help states who may resolve
`idefactory help lockout resolve` SHALL state that the resolver is any identity that differs from the locked agent, that under policy version 2 it must be a verified principal, and that the factory does not verify that it is a person. It SHALL NOT describe the resolver as a human.

#### Scenario: Resolver rule
- **WHEN** the user runs `idefactory help lockout resolve`
- **THEN** the output states the distinct-identity rule and the policy version 2 principal rule
- **AND** the output does not call the resolver a human

### Requirement: Checks help
Help SHALL document `idefactory checks add` with its argv forms and its refusal to replace an entry, and SHALL state that `idefactory checks preview` is read-only except for a classified failure event, separates blocking from advisory kinds, and exits non-zero when a kind blocks an open work item. Global help SHALL list `checks add` in the same usage line as its command help.

#### Scenario: Checks add help
- **WHEN** the user runs `idefactory help checks add`
- **THEN** the output names `--argv`, `--argv-file`, and `--argv-json`
- **AND** it says an existing entry is not replaced

#### Scenario: Checks preview help
- **WHEN** the user runs `idefactory help checks preview`
- **THEN** the output says it changes no operational state, names the failure-event exception, and names the blocking and advisory lists and the non-zero exit

#### Scenario: Usage lines agree
- **WHEN** global help and `idefactory help checks add` are both printed
- **THEN** the usage line for `checks add` is the same in both

### Requirement: Findings help
Help for `attempt transition` SHALL describe the `findings` evidence key: that it is accepted only for `rejected`, its record fields and the allowed severities, and that a clean rejection below the cap opens the next attempt without a lockout while the capping rejection and integrity violations write one. The `--json` help document SHALL list `findings` with its type.

#### Scenario: Findings in help
- **WHEN** the user reads help for `attempt transition`
- **THEN** it names `findings`, the fields `id`, `location`, `severity`, `evidence`, and `requiredChange`, and the severities `blocker`, `major`, and `minor`

#### Scenario: Consequences in help
- **WHEN** the user reads help for `attempt transition`
- **THEN** it says a clean rejection below the cap opens the next attempt
- **AND** it says the capping rejection writes a lockout

### Requirement: Operation recovery help
Help SHALL document `idefactory mcp record` with its flags and the closed cause, decision, outcome, and read-back sets, and SHALL describe the check-first rule, the retry cap, the ack refusal for unresolved operations, and the progress shown by `mcp pending`. The global usage text SHALL stay unchanged.

#### Scenario: Record help
- **WHEN** the user runs `idefactory help mcp record`
- **THEN** the output lists the causes, decisions, outcomes, and read-back values
- **AND** it states the check-first rule

#### Scenario: Ack help
- **WHEN** the user runs `idefactory help mcp ack`
- **THEN** the output says ack refuses when an operation is unresolved

#### Scenario: Global help unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Failure code help
CLI help SHALL document the closed failure codes, their actor and retry classifications, and how to obtain recovery guidance in text and JSON, including usage failures and failures without a supported recovery. Successful help output MAY change to document the codes and classified audit events.

#### Scenario: Usage error guidance
- **WHEN** an invalid invocation produces a usage code
- **THEN** the documented guidance identifies the relevant help command and who may run it

#### Scenario: Unknown failure guidance
- **WHEN** an unexpected failure has no supported recovery
- **THEN** help documents that a person must decide what to do and that a blind retry is not guaranteed safe

### Requirement: Approvals help
`idefactory help approvals pending` SHALL state that the command lists waiting stops and expiring approvals, that it writes nothing unless `--notify` is given, what `--notify` sends and that it sends once per approval and hook, and the `notify` settings. The global usage text SHALL NOT change.

#### Scenario: Help content
- **WHEN** the user runs `idefactory help approvals pending`
- **THEN** the output names `--json`, `--notify`, `reminderWindowMinutes`, `timeoutSeconds`, `urlEnv`, and the once-only rule

#### Scenario: Group help
- **WHEN** the user runs `idefactory help approvals`
- **THEN** the output lists `pending` with a one-line summary

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Scrap command help is targeted and machine-readable
`idefactory help scrap`, `idefactory scrap --help`, and `idefactory help scrap --json` SHALL print targeted help for `scrap` naming the `<change>` argument, the flags `--dry-run`, `--confirm`, `--by`, `--reason`, `--delete-branch`, `--principal-provider`, `--principal-subject`, `--json`, and `--path`, its mutating effect (with `--dry-run` noted as read-only), its `human` authority level, and examples.

#### Scenario: Scrap help in text and JSON
- **WHEN** the user runs `idefactory help scrap` and `idefactory help scrap --json`
- **THEN** both list `--dry-run`, `--confirm`, `--by`, `--reason`, and `--delete-branch`
- **AND** the JSON output has `schemaVersion: 1` and lists `scrap` as a writing command

### Requirement: Intent command help
Targeted help, group help (`idefactory help attempt`), and `--json` help SHALL document `attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, and `attempt reject` with their usage, flags, mutating effect, authority level where applicable, and zero-JSON examples. The global usage text SHALL remain unchanged.

#### Scenario: Group help lists intent subcommands
- **WHEN** the user runs `idefactory help attempt`
- **THEN** the output lists `begin`, `ready`, `handoff`, `accept`, and `reject` alongside the existing subcommands

#### Scenario: Targeted help for attempt ready
- **WHEN** the user runs `idefactory help attempt ready` and `idefactory help attempt ready --json`
- **THEN** both describe that it gathers `baseRev` and `changedFiles` from repository state and moves the attempt to `verifying` without JSON
- **AND** the `--json` output has `schemaVersion` 1 and lists the command as writing project state

#### Scenario: Global help unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text
