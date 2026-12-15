# recoverable-finalization Specification

## ADDED Requirements

### Requirement: Definition-of-done gate refuses before the finalization journal
When `.factory/definition-of-done.json` declares unmet `complete`-time items for a work item's effective tier and `complete` refuses for them, the refusal SHALL occur before any finalization journal is persisted and before any finalization target changes. The work item SHALL NOT be marked done. On the resume path, where a journal already exists, the frozen journal SHALL stay authoritative and the items SHALL NOT be re-evaluated.

#### Scenario: Definition-of-done refusal writes no journal
- **WHEN** a gated T1 attempt has passing checks but no recorded baseline for its declared outcome metric and `complete` runs
- **THEN** `complete` exits non-zero naming the missing item
- **AND** no finalization journal exists for the attempt and no finalization target changed

#### Scenario: Completion after recording uses the normal journal flow
- **WHEN** the missing confirmations are recorded after an earlier refusal and `complete` runs again
- **THEN** a finalization journal is persisted bound to the change, task, attempt, and source revision as before
- **AND** completion reaches one finalized state through the existing journal steps

#### Scenario: Resume does not re-evaluate done items
- **WHEN** a finalization journal already exists for the attempt and `complete` resumes it
- **THEN** completion proceeds from the frozen journal without re-checking definition-of-done items
