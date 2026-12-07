## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Failure code help
CLI help SHALL document the closed failure codes, their actor and retry classifications, and how to obtain recovery guidance in text and JSON, including usage failures and failures without a supported recovery. Successful help output MAY change to document the codes and classified audit events.

#### Scenario: Usage error guidance
- **WHEN** an invalid invocation produces a usage code
- **THEN** the documented guidance identifies the relevant help command and who may run it

#### Scenario: Unknown failure guidance
- **WHEN** an unexpected failure has no supported recovery
- **THEN** help documents that a person must decide what to do and that a blind retry is not guaranteed safe
