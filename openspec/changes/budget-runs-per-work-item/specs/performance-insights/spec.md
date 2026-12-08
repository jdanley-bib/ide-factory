## ADDED Requirements

### Requirement: Per-work-item budget metrics
The insights report SHALL include per-work-item budget usage derived from run-session records: agent steps per item, failures per item, elapsed time per item, and the count of items stopped by a per-item budget. Sessions written before per-item tracking existed SHALL be ignored for per-item distributions without failing the report.

#### Scenario: Per-item budget summary
- **WHEN** run sessions record per-item step, failure, and elapsed-time counters for completed and budget-stopped items
- **THEN** `idefactory insights` reports the per-item summaries and the count of budget-stopped items in both text and JSON output

#### Scenario: Legacy sessions without per-item records
- **WHEN** older run session files lack per-item budget counters
- **THEN** `idefactory insights` still succeeds and reports zero per-item samples for those sessions
