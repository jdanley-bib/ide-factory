# Spec Delta

## MODIFIED Requirements

### Requirement: Guidance matches the waiver rules

The help for `red waive`, the living documentation, and the shipped `factory-build`, `factory-tdd`, `factory-verify`, and governance guidance SHALL name `--invalid-red` and `red invalidate`, SHALL state that a post-implementation red is invalidated and not treated as genuine, and SHALL state that a waiver does not replace passing verification, distinct review, or lockouts.

#### Scenario: Help names the flags

- **WHEN** `idefactory help red waive` runs
- **THEN** its output names `--invalid-red` and `--acknowledge-not-stuck`

#### Scenario: Shipped copies name the flag

- **WHEN** each shipped copy of the `factory-build` skill is read
- **THEN** it names `--invalid-red` and `red invalidate` and states that a waiver does not replace passing verification, distinct review, or lockouts
