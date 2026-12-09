# authority-levels Spec Delta

## ADDED Requirements

### Requirement: Change scrapping is a human gate
The authority table SHALL contain `scrap-change` with level `human`, enforcement `identity`, and `principalUnderV2: true`. `EVENT_GATES` SHALL map `change.scrapped` to `scrap-change`.

#### Scenario: Scrap gate level and enforcement
- **WHEN** the authority table is read for `scrap-change`
- **THEN** its level is `human`, its enforcement is `identity`, and under policy version 2 its enforcement is `principal`

#### Scenario: Scrap event gate mapping
- **WHEN** a `change.scrapped` control event is evaluated by `gateForEvent`
- **THEN** it maps to `scrap-change`
