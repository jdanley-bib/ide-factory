## ADDED Requirements

### Requirement: Loop-detected events carry codes only
When the stuck detector fires, the factory SHALL append one `loop-detected` event to `.factory/observability/events.jsonl` carrying the change, task, attempt id, run id, check kind, failure code, diff hash, command digest, and repeat count. The event SHALL NOT carry raw check output, error messages, or notes.

#### Scenario: Loop event omits output text
- **WHEN** the stuck detector fires after three identical failing checks whose stderr contains diagnostic text
- **THEN** the event log gains one `loop-detected` event with codes and hashes only
- **AND** the event omits the stderr output text
