## MODIFIED Requirements

### Requirement: Attempt repoint requires the lease
`attempt repoint` SHALL require the writer lease whether it previews or applies, because it reads the same files that apply writes. On a held-lease refusal in an initialized project, the classified `command.error` is the only permitted append and no operational state SHALL change.

#### Scenario: Repoint under a held lease
- **WHEN** another process holds the writer lease and `attempt repoint` runs
- **THEN** the command fails naming the lease without changing operational state
- **AND** in an initialized project it appends only the classified `command.error` event

### Requirement: Red invalidation requires the lease
`red invalidate` SHALL require the writer lease. On a held-lease refusal in an initialized project, the classified `command.error` is the only permitted append and no operational state SHALL change.

#### Scenario: Invalidate under a held lease
- **WHEN** another process holds the writer lease and `red invalidate` runs
- **THEN** the command fails naming the lease without changing operational state
- **AND** in an initialized project it appends only the classified `command.error` event
