## ADDED Requirements

### Requirement: Self-recovery ladder for stuck steps
`src/lib/blocked-states.mjs` SHALL define an ordered self-recovery ladder as data containing the rungs `reread-spec-and-packet`, `shrink-item`, `fresh-context-role`, `stronger-model-profile` (with a `modelProfile` hint only, never choosing a model automatically), and `ask-reviewer-patch`. When a step stops with `loop-detected` or `unchanged-state`, the blocked-state report SHALL offer the next untried rung whose required authority the current actor holds, along with its recovery command.

#### Scenario: Next untried rung offered on loop-detected
- **WHEN** a step stops with `loop-detected` and no recovery rung has been tried yet
- **THEN** the blocked-state report lists the first eligible untried rung and its command
- **AND** the responsible actor is `implementing-agent`

#### Scenario: Tried rung is not repeated
- **WHEN** a rung has already been recorded as tried for the current stuck incident
- **THEN** the blocked-state report skips that rung and offers the next eligible untried rung

#### Scenario: Rung requiring higher authority is skipped
- **WHEN** the next untried rung requires `independent` authority and the current actor has `agent` authority
- **THEN** that rung is not offered to that actor

### Requirement: Exhausted ladder escalates to human with history
When all eligible rungs in the self-recovery ladder have been tried for the current stuck incident, the blocked-state report SHALL escalate to a `human`-level stop and SHALL include `rungsTried` listing the rungs attempted in order.

#### Scenario: All rungs tried produces human stop with rungsTried
- **WHEN** every eligible rung has been recorded as tried and the step stops again with `loop-detected`
- **THEN** the blocked-state report has responsible actor `human`
- **AND** the report lists all tried rungs in `rungsTried`
