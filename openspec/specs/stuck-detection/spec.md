# stuck-detection Specification

## Purpose
Detects repeated failing steps early by computing a deterministic fingerprint per step and stopping the step before it burns its budget.

## Requirements

### Requirement: Step fingerprint computation
The run command SHALL compute a step fingerprint from the check kind, failing test or error code, working-tree diff hash, and command digest, and SHALL store recent fingerprints for the active work item on the run session.

#### Scenario: Changing diff resets the streak
- **WHEN** an attempt records a failing check, edits the working tree so the diff hash changes, and records the same failing check again
- **THEN** the two fingerprints differ and no loop is reported

### Requirement: Consecutive repeat detection
When the same step fingerprint is recorded `run.loopRepeatThreshold` times in a row (default 3, valid range 2 to 10), the run command SHALL stop that step with stop reason `loop-detected` and SHALL name the repeated check kind and diff hash.

#### Scenario: Three identical failures trigger loop-detected
- **WHEN** an attempt records the same failing check with the same diff hash three times in a row under the default threshold
- **THEN** the run stops that step with `loop-detected`
- **AND** the output names the repeated check kind and diff hash

#### Scenario: Configurable threshold
- **WHEN** `.factory/config.json` sets `run.loopRepeatThreshold` to 2 and the same fingerprint occurs twice in a row
- **THEN** the run stops that step with `loop-detected`
