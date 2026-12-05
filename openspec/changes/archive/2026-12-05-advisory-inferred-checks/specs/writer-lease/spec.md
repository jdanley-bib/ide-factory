## MODIFIED Requirements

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
