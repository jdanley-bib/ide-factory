# recoverable-finalization Specification

## ADDED Requirements

### Requirement: Outcome gate refuses before the finalization journal
When the PO acceptance gate is enabled for a work item and `complete` refuses for a missing, stale, rejected, or human-unaccepted PO verdict, the refusal SHALL occur before any finalization journal is persisted and before any finalization target changes. The work item SHALL NOT be marked done, and no journal SHALL exist for that refusal to recover from.

#### Scenario: Gate refusal writes no journal
- **WHEN** a gated T1 attempt has passing checks but no human-accepted PO verdict and `complete` runs
- **THEN** `complete` exits non-zero
- **AND** no finalization journal exists for the attempt and no finalization target changed

#### Scenario: Completion after acceptance uses the normal journal flow
- **WHEN** the PO verdict is human-accepted after an earlier gate refusal and `complete` runs again
- **THEN** a finalization journal is persisted bound to the change, task, attempt, and source revision as before
- **AND** completion reaches one finalized state through the existing journal steps
