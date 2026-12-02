## MODIFIED Requirements

### Requirement: Human-only phrasing is reviewed
Every occurrence of "ask the human", "only the human", "only a human", or "wait for the human" in a shipped template SHALL match an entry in the guidance allowlist that names either a gate the authority table marks `human` or a reserved reason of `product-decision` or `install-decision`. A test SHALL fail for an occurrence with no entry or with an entry whose gate is not human-level.

#### Scenario: Unlisted phrase
- **WHEN** a template gains "ask the human first" with no allowlist entry
- **THEN** the guidance test fails naming the file

#### Scenario: Entry with a non-human gate
- **WHEN** an allowlist entry names a gate whose level is `independent`
- **THEN** the guidance test fails naming that entry

#### Scenario: Vacuous red is not human-only
- **WHEN** the shipped `factory-tdd`, `factory-verify`, and `factory-build` skills are read
- **THEN** none tells the agent to ask the human first on `vacuous-red`
- **AND** each says a `vacuous-red` result from an optional red run needs no recovery

## ADDED Requirements

### Requirement: Verify skills name the verification command and the optional red
The installed factory-build, factory-tdd, and factory-verify skills SHALL name `idefactory verify run` and SHALL describe `--red` as optional evidence. They SHALL tell the session to stop on `infrastructure-failure` and to continue on `vacuous-red`. They SHALL NOT instruct the session to send a pass boolean, a red object, or a verification object on an attempt transition.

#### Scenario: Verify skill does not invent a payload
- **WHEN** the installed factory-verify skill is read
- **THEN** it names `idefactory verify run`
- **AND** it does not instruct the session to attach a pass boolean to an attempt transition

#### Scenario: Build skill continues on vacuous red
- **WHEN** the installed factory-build skill is read
- **THEN** it tells the session that a `vacuous-red` result from an optional red run means the behavior already exists and that work continues

#### Scenario: Build skill stops on infrastructure failure
- **WHEN** the installed factory-build skill is read
- **THEN** it tells the session to stop on `infrastructure-failure`

#### Scenario: Red is described as optional
- **WHEN** the installed factory-build, factory-tdd, and factory-verify skills are read
- **THEN** each describes `--red` as optional and none requires it before production code

### Requirement: Skills keep the red exception warnings
The installed factory-build skill SHALL name `idefactory red reuse` and `idefactory red waive` as human-authorized options for anyone who records red evidence. It SHALL tell the session to warn the human that a waiver before the system is stuck is discouraged, and to pass `--acknowledge-not-stuck` only after the human acknowledges that warning.

#### Scenario: Build skill names the exceptions
- **WHEN** the installed factory-build skill is read
- **THEN** it names `idefactory red reuse` and `idefactory red waive`
- **AND** it tells the session to ask the human before running either

#### Scenario: Skill warns before an unstuck waiver
- **WHEN** the installed factory-build skill is read
- **THEN** it tells the session to warn that a waiver before the system is stuck is discouraged
- **AND** it tells the session to pass `--acknowledge-not-stuck` only after the human acknowledges the warning

### Requirement: Adapters carry the scenario review wording
Every generated factory-review command, in the Cursor, Claude Code, GitHub Copilot, and Cline adapters, and every shipped copy of the factory-build skill SHALL carry the same scenario review wording as the source templates. None SHALL tell the reviewer to accept only if a failing test was written first, or say acceptance requires red evidence.

#### Scenario: Generated review commands
- **WHEN** init finishes in a new project
- **THEN** the review command in each of the four adapters tells the reviewer to check each packet scenario against the diff and its tests
- **AND** none contains failing-test-first wording

#### Scenario: Shipped build skill copies
- **WHEN** the factory-build skill in `templates/skills` and in each shipped IDE skill directory is read
- **THEN** each carries the same scenario review wording

#### Scenario: Upgrade restores the scenario wording
- **WHEN** a generated review command holds the earlier conditional red wording and upgrade runs
- **THEN** it holds the scenario wording

## REMOVED Requirements

### Requirement: Verify skills name the verification command
**Reason**: The skills no longer tell the session to stop on `vacuous-red` or to record `--red` for a failing test on a `code` item.
**Migration**: Use `Verify skills name the verification command and the optional red`.

### Requirement: Adapters carry the conditional review wording
**Reason**: The review wording is no longer conditional on a red.
**Migration**: Use `Adapters carry the scenario review wording`.

### Requirement: Red-stop guidance order
**Reason**: The skills no longer steer the agent through a method proposal, an invalidation, and a waiver on a vacuous red, because nothing waits on a red.
**Migration**: None. The commands stay documented in `idefactory help`.
