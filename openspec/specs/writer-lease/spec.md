# writer-lease Specification

## Purpose
Prevents concurrent CLI processes from racing factory mutations while allowing deterministic recovery when a command crashes and leaves an expired lease.

## Requirements

### Requirement: Exclusive writer lease
Before a mutating CLI command changes factory state, it SHALL acquire one project-scoped lease atomically. The lease SHALL contain schema version, lease id, command, owner process, acquisition time, and expiry time. While a valid lease exists, another mutating command SHALL exit non-zero with a clear lease-held error and SHALL NOT run its mutation.

#### Scenario: Concurrent writer refused
- **WHEN** one mutating command holds a non-expired lease and a second mutating command starts
- **THEN** the second command exits non-zero with a lease-held error
- **AND** its requested factory mutation does not occur

#### Scenario: One acquisition winner
- **WHEN** two mutating commands race to acquire an absent lease
- **THEN** exactly one command acquires it
- **AND** the other exits without running its mutation

### Requirement: Mutating command scope
Init, upgrade, sync-tasks, next, run, attempt start or transition, verify run or import, complete, approve, reject, lockout create or resolve, checks add, and resume SHALL require the writer lease. Status, doctor, help, checks preview, and attempt show SHALL be read-only and SHALL NOT acquire it. Halt SHALL remain available as a safety override while a lease is held.

#### Scenario: Read-only command during mutation
- **WHEN** status, doctor, checks preview, or attempt show runs while a writer lease is held
- **THEN** it runs without acquiring or deleting that lease

#### Scenario: Halt during mutation
- **WHEN** halt runs while a writer lease is held
- **THEN** the HALT file is set without stealing or deleting the lease

#### Scenario: Checks add under the lease
- **WHEN** `checks add` runs while another process holds the writer lease
- **THEN** it exits with the lease-held error and `checks.json` is unchanged

### Requirement: Lease release
The owning command SHALL remove its lease on normal success or handled error only when the stored lease id still equals the id it acquired. It SHALL NOT remove a successor's lease.

#### Scenario: Error releases lease
- **WHEN** a leased command exits through a handled error
- **THEN** a later mutating command can acquire the lease

#### Scenario: Owner mismatch
- **WHEN** the lease id changes before the original owner releases
- **THEN** the original owner does not delete the changed lease

### Requirement: Expired lease recovery
A lease SHALL expire five minutes after acquisition. A contender SHALL NOT steal a non-expired lease. For an expired lease, contenders SHALL use an atomic stale-lease takeover so exactly one acquires a new lease. A malformed or unsupported lease SHALL fail closed with a clear recovery error and SHALL NOT be deleted automatically.

#### Scenario: Expired lease reclaimed
- **WHEN** the lease expiry is in the past and two mutating commands contend
- **THEN** exactly one command acquires a new lease
- **AND** the other exits without mutation

#### Scenario: Corrupt lease blocks
- **WHEN** the lease record is unreadable or has an unsupported schema
- **THEN** a mutating command exits with a lease-recovery error
- **AND** it does not delete the record or run its mutation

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

### Requirement: Resume decisions are made under the lease
The run command SHALL take the writer lease before it reads the latest run session, and SHALL resume a paused session, abandon an idle session, open a successor session, and write the resulting session only while it holds the lease. A contender SHALL exit with the lease-held error and SHALL NOT change any session file.

#### Scenario: Two sessions resume one checkpoint
- **WHEN** two `run --resume` commands start against the same paused session and one holds the lease
- **THEN** the lease holder resumes the session and continues
- **AND** the other exits with the lease-held error and the session file shows one resume

#### Scenario: Resume after release
- **WHEN** the lease holder exits and a later `run --resume` starts
- **THEN** the later command takes the lease and continues the same session

#### Scenario: Abandonment under the lease
- **WHEN** one `run` holds the lease and finds an idle open session
- **THEN** only that command marks the session abandoned and opens the successor
- **AND** a concurrent `run` changes neither file

#### Scenario: Linked worktrees share the lease
- **WHEN** `state.location` is `local` and two linked worktrees of one repository each run `run --resume`
- **THEN** only one holds the lease at a time

### Requirement: Scrap acquires the writer lease only when mutating
`scrap` SHALL be registered as a mutating command requiring the exclusive writer lease before reading or modifying state. `scrap dry-run` (`idefactory scrap <change> --dry-run`) SHALL be registered as a read-only command and SHALL NOT acquire or delete the writer lease.

#### Scenario: Mutating scrap refused under held lease
- **WHEN** another process holds a non-expired writer lease and `idefactory scrap <change> --by alice --reason "restart" --confirm` runs
- **THEN** the command exits non-zero with the lease-held error
- **AND** no OpenSpec or `.factory/` files are removed or modified

#### Scenario: Dry-run scrap succeeds while lease is held
- **WHEN** another process holds a non-expired writer lease and `idefactory scrap <change> --dry-run` runs
- **THEN** the dry-run succeeds without acquiring or deleting the writer lease
