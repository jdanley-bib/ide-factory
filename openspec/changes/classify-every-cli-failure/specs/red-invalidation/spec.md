## MODIFIED Requirements

### Requirement: An agent can withdraw a red that is not genuine
`idefactory red invalidate <attemptId> --kind <kind> --class <class> --note "<text>" --by <identity>` SHALL record that the attempt's current failing CLI red for that kind is not genuine. The class SHALL be `post-implementation` or `wrong-failure`. The command SHALL NOT modify the stored red. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Red is invalidated
- **WHEN** an attempt holds a failing CLI red for `unit` and `red invalidate` runs with a class, a note, and an identity
- **THEN** an invalidation file is written naming the red's digest and the class
- **AND** the stored red record is unchanged

#### Scenario: No failing red
- **WHEN** the attempt has no failing CLI red for the kind
- **THEN** the command fails and writes no operational state

#### Scenario: Unknown class
- **WHEN** the class is not `post-implementation` or `wrong-failure`
- **THEN** the command fails naming the allowed classes

#### Scenario: Missing required value
- **WHEN** `--note`, `--class`, `--kind`, or `--by` is missing
- **THEN** the command fails and writes no operational state

### Requirement: Invalidations are limited per kind
A kind SHALL have at most two invalidations on an attempt. A further request SHALL be refused with a message that names the human waiver as the remaining exit, and SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Third invalidation
- **WHEN** an attempt already has two invalidations for `unit`
- **THEN** a third `red invalidate` for `unit` is refused naming `red waive --invalid-red`

### Requirement: Invalidation does not displace exceptions
`red invalidate` SHALL refuse a kind that already has a reuse or waiver exception on the attempt. An invalidation SHALL NOT count toward the one-exception-per-kind rule, and a later human waiver for the kind SHALL remain possible. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Kind already waived
- **WHEN** the attempt has a waiver exception for `unit`
- **THEN** `red invalidate` for `unit` is refused and writes no operational state

#### Scenario: Waiver after invalidation
- **WHEN** a `unit` red was invalidated and a human then records an invalid-red waiver for `unit`
- **THEN** the waiver is recorded and the invalidation remains
