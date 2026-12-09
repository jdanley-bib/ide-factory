# writer-lease Spec Delta

## ADDED Requirements

### Requirement: Scrap acquires the writer lease only when mutating
`scrap` SHALL be registered as a mutating command requiring the exclusive writer lease before reading or modifying state. `scrap dry-run` (`idefactory scrap <change> --dry-run`) SHALL be registered as a read-only command and SHALL NOT acquire or delete the writer lease.

#### Scenario: Mutating scrap refused under held lease
- **WHEN** another process holds a non-expired writer lease and `idefactory scrap <change> --by alice --reason "restart" --confirm` runs
- **THEN** the command exits non-zero with the lease-held error
- **AND** no OpenSpec or `.factory/` files are removed or modified

#### Scenario: Dry-run scrap succeeds while lease is held
- **WHEN** another process holds a non-expired writer lease and `idefactory scrap <change> --dry-run` runs
- **THEN** the dry-run succeeds without acquiring or deleting the writer lease
