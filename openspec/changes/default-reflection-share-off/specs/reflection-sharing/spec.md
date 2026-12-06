# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: New installs default to on`
- TO: `### Requirement: New installs default to undecided`

## MODIFIED Requirements

### Requirement: New installs default to undecided
When init creates `.factory/config.json` without a sharing flag, it SHALL set `reflection.share` to `undecided`; interactive init SHALL ask once with no as the default. Explicit flags SHALL record their selected value. Init SHALL print the sharing notice and sample body, and SHALL leave an existing `.factory/config.json` byte-for-byte unchanged.

#### Scenario: Non-interactive default
- **WHEN** init runs non-interactively in a new project with no sharing flag
- **THEN** `reflection.share` is `undecided`
- **AND** the output includes the notice and sample body
- **AND** the output names `idefactory reflect share on` and `idefactory reflect share off`

#### Scenario: Interactive default is no
- **WHEN** an interactive init asks about sharing and the person accepts the default or answers no
- **THEN** `reflection.share` is `off`
- **AND** init asks only once

#### Scenario: Interactive opt-in
- **WHEN** an interactive init asks about sharing and the person answers yes
- **THEN** `reflection.share` is `on`

#### Scenario: Explicit opt-in flag
- **WHEN** init runs with `--share-reflections`
- **THEN** `reflection.share` is `on`

#### Scenario: Opt out at init
- **WHEN** init runs with `--no-share-reflections`
- **THEN** `reflection.share` is `off`

#### Scenario: Existing value kept
- **WHEN** `.factory/config.json` already exists and init runs
- **THEN** it is byte-for-byte unchanged

## ADDED Requirements

### Requirement: Upgrade preserves and discloses an existing sharing choice
When upgrade runs on a project with an explicit `reflection.share` value of `on` or `off`, it SHALL preserve that value and print a notice naming the setting and its current value.

#### Scenario: Existing sharing remains on
- **WHEN** an existing project with `reflection.share: on` is upgraded
- **THEN** its setting is unchanged
- **AND** the output names `reflection.share` and says sharing is on

#### Scenario: Existing sharing remains off
- **WHEN** an existing project with `reflection.share: off` is upgraded
- **THEN** its setting is unchanged
- **AND** the output names `reflection.share` and says sharing is off
