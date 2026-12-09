# Spec Delta

## ADDED Requirements

### Requirement: Role packets include product context
Every role packet rendered by `idefactory next` and every role-scoped orchestration request rendered by `idefactory run` SHALL include a Product context section that lists the `.factory/product/` file paths and includes bounded excerpts for each filled file. Including `.factory/product/` SHALL NOT weaken single-role charter and history isolation.

#### Scenario: Next packet with filled product context
- **WHEN** `.factory/product/vision.md` and `.factory/product/constraints.md` are filled and `idefactory next` renders a work packet
- **THEN** the packet includes a Product context section with bounded excerpts of `vision.md` and `constraints.md`
- **AND** the packet names the `.factory/product/` file paths so the role can read more
- **AND** the packet still names only the active role's charter and history

#### Scenario: Run orchestration request with filled product context
- **WHEN** `.factory/product/glossary.md` is filled and `idefactory run` prints a role-scoped orchestration request
- **THEN** the request includes the Product context section with the bounded excerpt of `glossary.md` and the `.factory/product/` file paths

#### Scenario: Packet when no product context files are filled
- **WHEN** all `.factory/product/` files are unfilled templates or absent and `idefactory next` renders a work packet
- **THEN** the packet does not fail
- **AND** it does not include template placeholder text as product context
