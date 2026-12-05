## ADDED Requirements

### Requirement: Pause and resume events carry codes only
A paused session SHALL append one `run.paused` event naming the run id, change, and pause cause. A resume of a paused session SHALL append one `run.resumed` event naming the run id, change, resume count, and the previous status. An abandoned session SHALL append one `run.abandoned` event naming the run id, the successor run id, change, and idle duration. These events SHALL NOT carry error text, notes, check output, or checkpoint contents.

#### Scenario: Pause event
- **WHEN** the wall-clock budget pauses a session
- **THEN** the log gains one `run.paused` event with pause cause `wall-clock`
- **AND** the event omits any text field

#### Scenario: Resume event
- **WHEN** a run continues a paused session
- **THEN** the log gains one `run.resumed` event with the new resume count

#### Scenario: Abandon event
- **WHEN** a run abandons an idle open session and opens a successor
- **THEN** the log gains one `run.abandoned` event naming both run ids
