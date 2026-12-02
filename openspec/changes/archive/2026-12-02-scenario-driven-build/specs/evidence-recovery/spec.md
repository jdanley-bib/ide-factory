## ADDED Requirements

### Requirement: Reopens are visible
Status, the reviewer packet, and the pull request verdict comment SHALL show each reopen with its time, identity, purpose, kinds, and reason, and the prior verdict.

#### Scenario: Reviewer sees the reopen
- **WHEN** a reviewer packet is rendered for a reopened attempt
- **THEN** it shows the reopen reason and kinds and the earlier verdict and reviewer

#### Scenario: Completion does not fail for a missing red
- **WHEN** completion is requested on an accepted attempt that has no red, exception, or method
- **THEN** the completion does not fail for the missing red
- **AND** its error, if any, does not name `idefactory attempt reopen`

## REMOVED Requirements

### Requirement: Reopens are visible and discoverable
**Reason**: Completion no longer fails for a missing red, so there is no error to name `idefactory attempt reopen`.
**Migration**: Use `Reopens are visible`. `attempt reopen` stays available for a person who chooses to record red evidence after acceptance.
