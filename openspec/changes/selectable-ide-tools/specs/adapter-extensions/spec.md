# Spec Delta

## MODIFIED Requirements

### Requirement: Extensions load into every adapter copy
Init and upgrade SHALL inline the extension for a name into every generated file of that kind and name for the selected tools: each skill directory in use for a skill extension, each selected tool's command location for a command extension, and the rule or agent file of each selected tool for the rules extension. The text SHALL be placed in a marked section after the factory text and before the owned marker.

#### Scenario: Skill extension
- **WHEN** `.factory/extensions/skills/factory-build.md` holds project review rules and upgrade runs
- **THEN** each `factory-build/SKILL.md` copy in a skill directory in use holds those rules in the marked section

#### Scenario: Command extension
- **WHEN** `.factory/extensions/commands/factory-review.md` exists, `grok-build` and `claude` are selected, and upgrade runs
- **THEN** each `factory-review` command file of those tools holds the text
- **AND** its front matter and trailing owned marker are unchanged

#### Scenario: Same text everywhere
- **WHEN** an extension is loaded
- **THEN** the section text is identical in every copy it appears in

## ADDED Requirements

### Requirement: Unused command extension is reported
When a command extension names a command for which no selected tool has a command file, init and upgrade SHALL leave the extension file unchanged and SHALL report it as unused, naming the skill extension path that applies to a Copilot-only selection.

#### Scenario: Copilot-only selection
- **WHEN** only `copilot` is selected and `.factory/extensions/commands/factory-review.md` exists
- **THEN** the file is byte-for-byte unchanged
- **AND** the report lists it as unused and names `.factory/extensions/skills/factory-review.md`
