# product-context Specification

## Purpose

Stores human-authored product and domain context files under `.factory/product/` and provides an IDE-session drafting skill so every factory role receives bounded excerpts and file paths without web research or CLI-launched models.

## Requirements

### Requirement: Product context templates created by init and upgrade
`idefactory init` and `idefactory upgrade` SHALL create missing `.factory/product/` files from the five short template files: `vision.md`, `personas.md`, `glossary.md`, `constraints.md`, and `codebase-map.md`. Each template SHALL carry the explicit unfilled marker `<!-- idefactory:template:unfilled -->`. Neither `init` nor `upgrade` SHALL overwrite an existing file under `.factory/product/`.

#### Scenario: New project initialization
- **WHEN** `idefactory init` runs in a project with no `.factory/product/` directory
- **THEN** `.factory/product/` contains `vision.md`, `personas.md`, `glossary.md`, `constraints.md`, and `codebase-map.md`
- **AND** each file contains the unfilled template marker

#### Scenario: Existing product context files are preserved
- **WHEN** `idefactory init` runs in a project where `.factory/product/vision.md` already has human-authored content
- **THEN** `.factory/product/vision.md` is left unchanged
- **AND** any missing files from the five-file set are created as unfilled templates

#### Scenario: Upgrade scaffolds missing templates without overwriting
- **WHEN** `idefactory upgrade` runs in an initialized project that has `.factory/product/vision.md` with human-authored content and is missing the other four files
- **THEN** `vision.md` is left unchanged
- **AND** the four missing files are created as unfilled templates under `.factory/product/`
- **AND** `idefactory upgrade --dry-run` writes no files

### Requirement: Unfilled template detection
The system SHALL treat a `.factory/product/` file as unfilled when it contains the unfilled template marker or has no non-whitespace content, and as filled otherwise.

#### Scenario: Template marker present
- **WHEN** a `.factory/product/` file still contains the unfilled template marker
- **THEN** the system classifies that file as unfilled

#### Scenario: Human-authored content without marker
- **WHEN** a human replaces the template text and removes the unfilled marker in `.factory/product/vision.md`
- **THEN** the system classifies `vision.md` as filled

### Requirement: Doctor warns on unfilled product context files
`idefactory doctor` SHALL report each unfilled `.factory/product/` file, each missing `.factory/product/` file, and each pending `.factory/product/<name>.draft.md` file as a warning and SHALL NOT report any of them as an error.

#### Scenario: Unfilled templates after init
- **WHEN** `idefactory doctor` runs immediately after `idefactory init`
- **THEN** `doctor` reports warnings naming the unfilled `.factory/product/` files
- **AND** `doctor` records zero errors for `.factory/product/`

#### Scenario: Filled files clear warnings
- **WHEN** all five `.factory/product/` files are filled and no `.draft.md` files exist and `idefactory doctor` runs
- **THEN** `doctor` emits no warnings about `.factory/product/` files

#### Scenario: Partial fill
- **WHEN** `vision.md` and `glossary.md` are filled while the other three files remain unfilled templates
- **THEN** `doctor` warns only about `personas.md`, `constraints.md`, and `codebase-map.md`

#### Scenario: Pending draft file warning
- **WHEN** `.factory/product/vision.draft.md` exists alongside a filled `vision.md` and `idefactory doctor` runs
- **THEN** `doctor` reports a warning naming `.factory/product/vision.draft.md`
- **AND** `doctor` records zero errors for `.factory/product/`

### Requirement: Bounded product context excerpts
When building a role packet, the system SHALL extract a bounded excerpt from each filled `.factory/product/` file, preserving the file path so the role can read the full file on demand. Unfilled template files SHALL NOT have their placeholder body excerpted into the packet.

#### Scenario: Filled file exceeds excerpt limit
- **WHEN** `.factory/product/constraints.md` is filled and longer than the per-file excerpt limit
- **THEN** the excerpt is truncated to the bound and notes that the full text is in `.factory/product/constraints.md`

#### Scenario: Unfilled files are not excerpted
- **WHEN** all five `.factory/product/` files are unfilled templates
- **THEN** no template placeholder body is excerpted into the packet
- **AND** the packet still names `.factory/product/` file paths or notes that no product context files are filled yet

### Requirement: IDE-session product context drafting
The factory SHALL ship a `factory-product-draft` skill and `/factory-product-draft` command installed by `init` and `upgrade` so the IDE session model can draft the five `.factory/product/` files from the repository and human-provided material without web research. The CLI SHALL NOT launch a model process for drafting.

#### Scenario: Skill and command are installed
- **WHEN** `idefactory init` or `idefactory upgrade` runs
- **THEN** the `factory-product-draft` skill and `/factory-product-draft` command are installed for the project's configured tools
- **AND** the skill instructs the session model to draft only from the repository and human-provided material with no web research

### Requirement: Draft safety and claim tagging
The `factory-product-draft` skill SHALL instruct the IDE session model to write drafts only over `.factory/product/` files still carrying `<!-- idefactory:template:unfilled -->` (preserving that marker until human review) or into `.factory/product/<name>.draft.md` when a file is already filled, SHALL prohibit overwriting any filled file, and SHALL require every drafted claim to be tagged as sourced or `ASSUMPTION`.

#### Scenario: Unfilled file receives a marked draft
- **WHEN** the `factory-product-draft` skill is read for an unfilled `.factory/product/` file
- **THEN** it tells the session model to preserve `<!-- idefactory:template:unfilled -->`, tag every drafted claim as sourced or `ASSUMPTION`, and ask the human to review and remove the marker to accept the file

#### Scenario: Filled file is never overwritten
- **WHEN** the `factory-product-draft` skill is read for an already-filled `.factory/product/` file
- **THEN** it tells the session model never to overwrite the filled file and to write any requested draft to `.factory/product/<name>.draft.md` instead
