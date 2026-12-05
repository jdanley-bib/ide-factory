## ADDED Requirements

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
