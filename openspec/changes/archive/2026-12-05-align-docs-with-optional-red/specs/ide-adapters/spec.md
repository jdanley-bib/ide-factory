## ADDED Requirements

### Requirement: Instruction section states the gate freeze

The shared instruction section that init and upgrade write between the `idefactory:start` and `idefactory:end` markers of `AGENTS.md`, `.github/copilot-instructions.md`, and `CLAUDE.md` SHALL state that no gate, check, or lockout is added without a statement, in the proposal that adds it, of the observed friction or outcome it serves and the cost it adds, and that existing gates stay as they are. Text outside the markers SHALL NOT change.

#### Scenario: Init writes the freeze
- **WHEN** init finishes with `--tools copilot`
- **THEN** the marked section of `AGENTS.md` and of `.github/copilot-instructions.md` contains the gate-freeze statement

#### Scenario: Upgrade adds the freeze to an unmodified section
- **WHEN** a project holds an earlier shipped rendering of the section and upgrade runs
- **THEN** the section contains the gate-freeze statement
- **AND** text outside the markers is unchanged

#### Scenario: Edited section is preserved
- **WHEN** the marked section holds project edits and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as preserved
