## ADDED Requirements

### Requirement: A capped lockout stops for a person
When the active lockout has cause `retry-cap`, the `reviewer-lockout` report SHALL name the actor `human`, SHALL list the option `resolve-capped-lockout` with authority level `human` as its first usable option instead of `resolve-lockout`, and SHALL say the work item reached the rejection cap. A lockout with any other cause, or with no cause, SHALL keep `resolve-lockout` with authority level `independent`.

#### Scenario: Capped lockout report
- **WHEN** `run` stops on an active lockout with cause `retry-cap`
- **THEN** the report's actor and level are `human`
- **AND** `resolve-capped-lockout` is listed as supported and names `lockout resolve <id>`
- **AND** `resolve-lockout` is not listed

#### Scenario: Integrity lockout report
- **WHEN** `run` stops on an active lockout with cause `identity-conflict` or `untrusted-evidence`
- **THEN** the report's first usable option is `resolve-lockout` with level `independent`

#### Scenario: Manual lockout report
- **WHEN** `run` stops on a lockout made with `idefactory lockout create`
- **THEN** the report is as it was before this change

### Requirement: Corrective continuation is reported
When a rejection opened a corrective attempt, `run` SHALL NOT stop with the `attempt-rejected` invariant for it, and the work item's current attempt SHALL be the new attempt. When the rejection opened none because opening failed, `run` SHALL stop with `attempt-rejected` and offer `start-new-attempt` as supported while no lockout is active.

#### Scenario: Run continues after a rejection
- **WHEN** a clean rejection below the cap opened the next attempt and `run` is called
- **THEN** `run` prints an implementer request for the new attempt
- **AND** it does not stop with `attempt-rejected`

#### Scenario: Failed opening falls back
- **WHEN** a clean rejection was recorded but its next attempt could not be opened and `run` is called
- **THEN** `run` stops with `attempt-rejected`
- **AND** `start-new-attempt` is listed as supported
