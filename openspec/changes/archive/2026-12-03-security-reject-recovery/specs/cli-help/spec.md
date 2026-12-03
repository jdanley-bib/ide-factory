# Spec Delta

## ADDED Requirements

### Requirement: Security stage help
Help for `attempt transition` SHALL state that entering `security-checking` is allowed only for work that requires the security stage, and that leaving it with `rejected` needs verdict `REJECT` and a `securityReviewerId` that differs from the implementer. It SHALL NOT say that rejection is only for security-stage work.

#### Scenario: Entry and rejection preconditions
- **WHEN** the user reads help for `attempt transition`
- **THEN** it states the entry rule for `security-checking`
- **AND** it states the verdict and reviewer identity needed to leave it with `rejected`

#### Scenario: Abandoned is not a target
- **WHEN** the user reads help for `attempt transition`
- **THEN** `abandoned` is listed as a state with no allowed transition out
- **AND** no state lists `abandoned` as a transition target
- **AND** the help names `attempt abandon` as the way to reach it

### Requirement: Attempt abandon help
`idefactory help attempt abandon` SHALL describe `--by` and `--reason`, the states it accepts, that all evidence is kept, that it grants no verdict, and that it is refused for the implementer, while HALT or a lockout is active, and at the retry cap. It SHALL state its level `independent` and enforcement label from the authority table. The global usage text SHALL NOT change.

#### Scenario: Abandon help
- **WHEN** the user runs `idefactory help attempt abandon`
- **THEN** the output shows the flags, the refusals, and that no evidence is deleted
- **AND** it states level `independent` and the enforcement label

#### Scenario: Group lists the subcommand
- **WHEN** the user runs `idefactory help attempt`
- **THEN** `attempt abandon` is listed with the other subcommands

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

### Requirement: Lockout resolve help states who may resolve
`idefactory help lockout resolve` SHALL state that the resolver is any identity that differs from the locked agent, that under policy version 2 it must be a verified principal, and that the factory does not verify that it is a person. It SHALL NOT describe the resolver as a human.

#### Scenario: Resolver rule
- **WHEN** the user runs `idefactory help lockout resolve`
- **THEN** the output states the distinct-identity rule and the policy version 2 principal rule
- **AND** the output does not call the resolver a human
