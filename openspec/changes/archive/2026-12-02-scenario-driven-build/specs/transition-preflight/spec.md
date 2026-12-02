## MODIFIED Requirements

### Requirement: The recovery stops where a decision is needed
The recovery SHALL stop and report when the attempt state is not the one the agent reasoned about, the preflight is not `ok`, another gate applies, a human gate applies, or the state or any side effect is ambiguous. A repeated transition SHALL NOT be treated as an approval, and the recovery SHALL NOT hand-edit state or create evidence.

#### Scenario: Attempt changed in between
- **WHEN** another reviewer recorded a verdict after the refusal
- **THEN** the preflight reports `ok` false
- **AND** the recovery stops without recording a second verdict

#### Scenario: Another gate applies
- **WHEN** the preflight reports a stale check, a halt, or a retry cap
- **THEN** the recovery does not run the transition

#### Scenario: Human gate unaffected
- **WHEN** the recovered verdict is an acceptance
- **THEN** completion still requires the approval and the independent identities it required before
- **AND** the recovery created no approval
