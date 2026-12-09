# Spec Delta

## Purpose

Stores human-authored product and domain context files under `.factory/product/` so every factory role receives bounded excerpts and file paths without web research or model-generated ideation.

## ADDED Requirements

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
`idefactory doctor` SHALL report each unfilled `.factory/product/` file as a warning and SHALL NOT report it as an error. Missing `.factory/product/` files in an existing project SHALL also be reported as warnings, not errors.

#### Scenario: Unfilled templates after init
- **WHEN** `idefactory doctor` runs immediately after `idefactory init`
- **THEN** `doctor` reports warnings naming the unfilled `.factory/product/` files
- **AND** `doctor` records zero errors for `.factory/product/`

#### Scenario: Filled files clear warnings
- **WHEN** all five `.factory/product/` files are filled and `idefactory doctor` runs
- **THEN** `doctor` emits no warnings about `.factory/product/` files

#### Scenario: Partial fill
- **WHEN** `vision.md` and `glossary.md` are filled while the other three files remain unfilled templates
- **THEN** `doctor` warns only about `personas.md`, `constraints.md`, and `codebase-map.md`

### Requirement: Bounded product context excerpts
When building a role packet, the system SHALL extract a bounded excerpt from each filled `.factory/product/` file, preserving the file path so the role can read the full file on demand. Unfilled template files SHALL NOT have their placeholder body excerpted into the packet.

#### Scenario: Filled file exceeds excerpt limit
- **WHEN** `.factory/product/constraints.md` is filled and longer than the per-file excerpt limit
- **THEN** the excerpt is truncated to the bound and notes that the full text is in `.factory/product/constraints.md`

#### Scenario: Unfilled files are not excerpted
- **WHEN** all five `.factory/product/` files are unfilled templates
- **THEN** no template placeholder body is excerpted into the packet
- **AND** the packet still names `.factory/product/` file paths or notes that no product context files are filled yet
