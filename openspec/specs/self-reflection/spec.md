# self-reflection Specification

## Purpose
Lets the factory find its own recurring friction from its recorded metrics and keep each pattern as a local finding with the evidence behind it, without anyone writing a report.

## Requirements

### Requirement: Findings from detectors
`idefactory reflect run` SHALL apply a fixed set of detectors to the insights and the autonomy report and SHALL write one finding per pattern to `.factory/reflections/<fingerprint>.json`. The detectors SHALL be `recurring-stop`, `redundant-intervention`, `unrecorded-stop`, `new-run-churn`, `retry-heavy-attempts`, `finalize-failures`, and `unclassified-failure`. It SHALL NOT launch a model or ask for input.

#### Scenario: A recurring stop
- **WHEN** the same invariant code stopped three distinct tasks
- **THEN** `reflect run` writes a `recurring-stop` finding for that code

#### Scenario: A recurring unclassified failure
- **WHEN** the log holds five `command.error` events for `attempt transition` on three distinct days
- **THEN** `reflect run` writes an `unclassified-failure` finding for `attempt transition`

#### Scenario: No friction
- **WHEN** no detector's pattern is present
- **THEN** `reflect run` writes no finding and says none were found

### Requirement: Fingerprint
A finding's fingerprint SHALL be a hash of its detector id and, when the detector has one, the invariant code or the command name, and SHALL NOT depend on any project data. The same pattern in any project SHALL have the same fingerprint.

#### Scenario: Same pattern, same fingerprint
- **WHEN** two projects each hit `recurring-stop` for `vacuous-red`
- **THEN** both findings have the same fingerprint

### Requirement: Evidence bar
Each finding SHALL have a status. It SHALL be `observing` until its detector's bar is met and `warranted` once it is met. The bar SHALL be a count of occurrences and of distinct tasks, or of distinct UTC days for a detector whose records name no task, defined per detector in one table. A finding SHALL NOT be submitted while it is `observing`.

#### Scenario: Below the bar
- **WHEN** a stop code stopped two distinct tasks and the bar is three
- **THEN** the finding is `observing`

#### Scenario: Unclassified failure below its bar
- **WHEN** a command has four unclassified failures on three distinct days and the bar is five occurrences on three days
- **THEN** the `unclassified-failure` finding is `observing`

#### Scenario: Bar met
- **WHEN** the count reaches the bar
- **THEN** the next `reflect run` sets the status to `warranted`

### Requirement: Findings are recomputed and never shrink
Each `reflect run` SHALL recompute a finding's counts from the records, and a stored count SHALL NOT decrease when records are fewer than before. Running it twice over the same records SHALL give the same files.

#### Scenario: Idempotent
- **WHEN** `reflect run` runs twice with no new records
- **THEN** the finding files are byte-for-byte identical

#### Scenario: Pruned records
- **WHEN** records are removed and `reflect run` runs
- **THEN** no stored count is lower than before

### Requirement: Findings hold no project text
A finding file SHALL hold the detector id, the invariant code or command name when present, counts, a rate when the detector has one, the first and last day seen, the factory version, the tool labels seen, the status, and the submission record. It SHALL NOT hold a change name, task id, attempt id, path, note, reason, check output, or environment value.

#### Scenario: Secret-like note
- **WHEN** a review note contains a secret-like string and `reflect run` runs
- **THEN** no finding file contains it
- **AND** no finding file contains a change name or task id

### Requirement: Reflect commands
`reflect list` SHALL print each finding with its status and counts and SHALL NOT write. `reflect preview <fingerprint>` SHALL print the issue body that `submit` would send for that finding and SHALL NOT write. `reflect decline <fingerprint>` SHALL set the status to `declined`, after which `submit` SHALL skip it and `reflect run` SHALL NOT set it to `warranted` again. Each SHALL accept `--json`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Preview
- **WHEN** `reflect preview` runs for a warranted finding
- **THEN** the output is the exact body `submit` would send
- **AND** no file is written and nothing is sent

#### Scenario: Declined stays declined
- **WHEN** a finding is declined and more evidence arrives
- **THEN** its status stays `declined`

### Requirement: Findings are shared team memory
`.factory/reflections/` SHALL be created by `reflect run`, not by init, and SHALL be committed with the project so a finding made in a cloud run reaches a local session.

#### Scenario: Not created by init
- **WHEN** init runs in a new project
- **THEN** `.factory/reflections/` does not exist

### Requirement: Show reflection issue content before publication authorization
Before a warranted reflection is authorized for publication, the system SHALL print the exact issue title and body that would be sent to GitHub. The displayed content SHALL match the payload used by submission.

#### Scenario: Publish authorization shows issue content
- **WHEN** publication authorization is requested for a warranted reflection
- **THEN** the exact issue title and body are printed before the authorization result
- **AND** the displayed title and body match the values that submission would send to GitHub

#### Scenario: Undecided consent sends nothing
- **WHEN** a warranted reflection is submitted while sharing is undecided
- **THEN** its exact issue title and body are displayed before the refusal
- **AND** no issue is sent and the finding remains warranted
