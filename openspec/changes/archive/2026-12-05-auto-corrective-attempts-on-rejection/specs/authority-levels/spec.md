## ADDED Requirements

### Requirement: Capped lockout resolution is a human gate
The authority table SHALL contain the gate `resolve-capped-lockout` with level `human` and enforcement `none`, for resolving a lockout whose cause is `retry-cap`. The gate for resolving any other lockout SHALL stay `resolve-lockout` at level `independent`.

#### Scenario: Gate levels
- **WHEN** the table is read for `resolve-capped-lockout` and for `resolve-lockout`
- **THEN** the first is `human` with enforcement `none`
- **AND** the second is `independent` with enforcement `identity`

#### Scenario: Resolution event gate
- **WHEN** a lockout with cause `retry-cap` is resolved
- **THEN** the `lockout.resolved` event is recorded under `resolve-capped-lockout`
- **AND** a lockout with another cause is recorded under `resolve-lockout`
