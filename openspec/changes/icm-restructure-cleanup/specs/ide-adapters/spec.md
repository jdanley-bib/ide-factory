# Spec Delta

## ADDED Requirements

### Requirement: Instruction section routes to product context
The shared instruction section that init and upgrade write between the `idefactory:start` and `idefactory:end` markers of `AGENTS.md`, `.github/copilot-instructions.md`, and `CLAUDE.md` SHALL route the session to `.factory/product/` product context (vision, personas, glossary, constraints, codebase map). Text outside the markers SHALL NOT change.

#### Scenario: Init writes the product routing
- **WHEN** init finishes with `--tools copilot`
- **THEN** the marked section of `AGENTS.md` and of `.github/copilot-instructions.md` names `.factory/product/` as the product-context location

#### Scenario: Upgrade adds the routing to an unmodified section
- **WHEN** a project holds an earlier shipped rendering of the section and upgrade runs
- **THEN** the section gains the `.factory/product/` routing bullet
- **AND** text outside the markers is unchanged

#### Scenario: Edited section is preserved
- **WHEN** the marked section holds project edits and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as preserved
