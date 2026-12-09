## MODIFIED Requirements

### Requirement: Status metrics
The JSON object SHALL include `halt`, `activeChange`, work counts for todo, in progress, done, blocked, and parked, a sanitized `parkedItems` list (each entry containing only `change`, `task`, `reasonCode`, `unparkConditionKind`, and `parkedAt`), and metrics for attempt counts by state, open runs, stop-reason counts, and approval counts by schema version. It SHALL NOT include approval notes, check logs, environment values, or secrets.

#### Scenario: Counts match stored records
- **WHEN** the factory has one todo work item, one parked work item, and one stopped run
- **THEN** the JSON work count for `todo` is 1 and for `parked` is 1
- **AND** `parkedItems` contains one entry with `change`, `task`, `reasonCode`, `unparkConditionKind`, and `parkedAt`
- **AND** that stop reason is present in the metrics

#### Scenario: Secrets stay out of status
- **WHEN** an approval note, parked question, or check log contains a secret-like string
- **THEN** the JSON status document does not contain that string
