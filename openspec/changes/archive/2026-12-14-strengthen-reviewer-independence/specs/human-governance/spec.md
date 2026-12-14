# Spec Delta: human-governance

## ADDED Requirements

### Requirement: Lockout resolution refuses the rejected attempt implementer
`idefactory lockout resolve <id>` SHALL refuse resolution when the resolver matches the `implementerId` of the rejected attempt associated with the lockout, even if the lockout's `agent` field holds a role name or different string. Under policy version 2, it SHALL also refuse resolution when the resolver's verified principal matches the implementer's verified principal recorded on that attempt.

#### Scenario: Implementer of rejected attempt tries to resolve lockout
- **WHEN** a lockout is linked to a rejected attempt implemented by `eng-1` and `lockout resolve` runs with `--resolver eng-1`
- **THEN** the command exits with an `identity-conflict` error and writes no resolution event

#### Scenario: Policy version 2 resolver shares implementer verified principal
- **WHEN** policy version is 2, the rejected attempt records implementer principal `alice@example.com`, and `lockout resolve` runs with a resolver whose verified principal is `alice@example.com`
- **THEN** the command exits with an `identity-conflict` error and writes no resolution event

#### Scenario: Distinct verified principal resolves lockout under policy version 2
- **WHEN** policy version is 2, the rejected attempt records implementer principal `alice@example.com`, and `lockout resolve` runs with a resolver whose verified principal is `bob@example.com`
- **THEN** the resolution event is written and the lockout no longer blocks completion
