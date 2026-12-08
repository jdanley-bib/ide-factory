## ADDED Requirements

### Requirement: A notification carries no authority
A notifier hook SHALL NOT approve, resolve, waive, or record anything, and the authority table SHALL NOT gain a gate for configuring or running one. Whether a stop is human-level for notification SHALL be read from the same effective level that the blocked-state report shows, including a gate a project raised to `human` in its config.

#### Scenario: No new gate
- **WHEN** the authority table is read after this change
- **THEN** it has no entry for notifier hooks

#### Scenario: Raised gate notifies
- **WHEN** a project raised a gate to `human` in its config and a stop on that gate is recorded
- **THEN** the hooks that listen for `blocked` run for it

#### Scenario: Hook output is not a decision
- **WHEN** a hook prints text that looks like an approval or exits zero
- **THEN** no approval, resolution, or transition is recorded
