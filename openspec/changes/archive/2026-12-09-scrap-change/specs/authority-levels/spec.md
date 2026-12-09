# authority-levels Spec Delta

## ADDED Requirements

### Requirement: Change scrapping and retained branch cleanup are human gates
The authority table SHALL contain `scrap-change` with level `human`, enforcement `identity`, and `principalUnderV2: true`, plus `clear-scrapped-branch` with level `human` and enforcement `none`. `EVENT_GATES` SHALL map `change.scrapped` to `scrap-change`.

#### Scenario: Scrap gate levels and enforcement
- **WHEN** the authority table is read for `scrap-change` and `clear-scrapped-branch`
- **THEN** `scrap-change` is `human` with enforcement `identity` (and `principal` under policy version 2)
- **AND** `clear-scrapped-branch` is `human` with enforcement `none`

#### Scenario: Scrap event gate mapping
- **WHEN** a `change.scrapped` control event is evaluated by `gateForEvent`
- **THEN** it maps to `scrap-change`
