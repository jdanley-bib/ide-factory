## ADDED Requirements

### Requirement: Next selects ready work only
`idefactory next` SHALL build a packet only for a work item that is ready: status `todo`, not held, and every dependency done and not held. It SHALL apply the same rule with and without `--change`, and the same rule as `idefactory run`. When no item is ready it SHALL build no packet, SHALL return the `no-ready-work` blocked-state report with its existing exit code, and SHALL NOT fall back to a `todo` item that is not ready.

#### Scenario: Dependency not finished
- **WHEN** a change has a `todo` item that depends on an item that is not done, and no other item is ready
- **THEN** next with `--change` builds no packet
- **AND** the output is the `no-ready-work` report

#### Scenario: Ready item chosen over a waiting one
- **WHEN** an earlier `todo` item waits on an unfinished dependency and a later `todo` item has none
- **THEN** next builds the packet for the later item

#### Scenario: Across changes
- **WHEN** next runs with no `--change` and only one change has a ready item
- **THEN** the packet is for that item
- **AND** an item with an unfinished dependency in another change is not chosen

#### Scenario: Held item
- **WHEN** the only `todo` item is deferred or dropped
- **THEN** next builds no packet

#### Scenario: Run and next agree
- **WHEN** run stops with `no-ready-work` for a change
- **THEN** next for the same change builds no packet

### Requirement: Empty next names what waits
When next builds no packet and `todo` items that are not held remain, its text SHALL give the count and, for the first three, the dependency ids each waits on. With `--json` the result SHALL carry the same facts as `waiting`, a list of change, task, and unfinished dependency ids. Existing keys and the exit code SHALL be unchanged.

#### Scenario: Waiting list
- **WHEN** next builds no packet and two `todo` items wait on unfinished dependencies
- **THEN** the text states two items wait and names the dependency ids
- **AND** `--json` has `waiting` with two entries and `empty: true`

#### Scenario: Nothing to do
- **WHEN** every item is done or held
- **THEN** `waiting` is empty
