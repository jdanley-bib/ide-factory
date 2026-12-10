# Spec Delta: guided-build

## ADDED Requirements

### Requirement: Ready work is ordered by priority score
Among ready work items (status `todo`, not held, and every dependency done and not held), `idefactory next` and `idefactory run` SHALL select the item with the highest numeric `slice.priority` first (prioritized items before unprioritized ones), breaking ties by descending unfinished dependent count and then dotted task id. The same rule SHALL apply with and without `--change`.

#### Scenario: Higher-priority ready item is selected first
- **WHEN** two items are ready and the later task id has a higher numeric `slice.priority` than the earlier task id
- **THEN** `next` builds the packet for the higher-priority item
- **AND** `run` selects that same item

#### Scenario: Prioritized item ranks ahead of unprioritized item
- **WHEN** one ready item has a numeric `slice.priority` and another ready item has no priority
- **THEN** `next` selects the item with a numeric `slice.priority`

#### Scenario: Equal priority breaks ties by dependents then dotted task id
- **WHEN** two ready items have the same `slice.priority` (or neither has a priority) and one unblocks more unfinished dependents
- **THEN** `next` selects the item that unblocks more dependents, falling back to dotted task id order when tied

#### Scenario: Unready high-priority item is not selected
- **WHEN** a higher-priority item waits on an unfinished dependency while a lower-priority item is ready
- **THEN** `next` builds the packet for the lower-priority ready item

### Requirement: Work packet includes slice metadata
When a work item has `slice` metadata, `idefactory next` and `idefactory run` SHALL render a `Slice` section in the work packet showing the slice's `outcome`, `demo` script, `priority`, and `riskTier` when present. When a work item has no `slice` metadata, the packet SHALL omit the `Slice` section.

#### Scenario: Packet for a sliced work item
- **WHEN** `idefactory next` renders a packet for a work item carrying `slice.outcome`, `slice.demo`, `slice.priority`, and `slice.riskTier`
- **THEN** the packet includes a `Slice` section displaying those values

#### Scenario: Packet for an unsliced work item
- **WHEN** `idefactory next` renders a packet for a work item with no `slice` metadata
- **THEN** the packet omits the `Slice` section
