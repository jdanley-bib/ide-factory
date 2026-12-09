## ADDED Requirements

### Requirement: Loop-detected blocked state
When the stuck detector fires, the blocked-state report SHALL use invariant code `loop-detected`, SHALL name the repeated check kind and diff hash, SHALL classify retry as `only-after-change`, and SHALL list supported recovery-ladder options when present with a human option last.

#### Scenario: Human option is last
- **WHEN** a `loop-detected` blocked state is built with supported recovery-ladder options available
- **THEN** the supported recovery-ladder options appear before the human option
- **AND** the human option is listed last

#### Scenario: No recovery ladder installed
- **WHEN** a `loop-detected` blocked state is built without recovery-ladder options
- **THEN** the report names the repeated check kind and diff hash and lists the human option
