# Spec Delta

## ADDED Requirements

### Requirement: Reflection guidance
Installed factory guidance SHALL tell the agent to run `idefactory reflect run` when a run stops, SHALL say that `idefactory reflect submit` runs only in a local session, never in a cloud run, and SHALL say that the agent does not run `idefactory reflect share on` for itself, because sharing is a project decision.

#### Scenario: Run skill
- **WHEN** the installed `factory-run` skill is read
- **THEN** it tells the agent to run `idefactory reflect run` when the run stops

#### Scenario: Cloud skill
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it names `idefactory reflect run` and says never to run `idefactory reflect submit`

#### Scenario: Sharing is the project's choice
- **WHEN** the installed `factory-governance` skill is read
- **THEN** it says the agent does not run `idefactory reflect share on`
- **AND** it says `idefactory reflect submit` is allowed only when `idefactory authorize --action share-report` reports `authorized: true`

#### Scenario: Every copy carries the wording
- **WHEN** the skill copies in each skill directory in use are compared with the template
- **THEN** each carries the same reflection guidance
