## MODIFIED Requirements

### Requirement: One resolved requirement set
Each work item SHALL have one resolved requirement set made of its required checks with their sources, the kinds for which a red may optionally be recorded, the human decisions it needs, and its dependencies. The packet, reviewer packet, status, run request, review handoff, and completion SHALL use the required checks from that set. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Consumers agree
- **WHEN** a profile adds `contract` to an item that lists only `unit`
- **THEN** the packet, the run request, the review handoff, and completion each require a passing `contract` check

#### Scenario: Print the set
- **WHEN** the user runs `idefactory requirements <change> <task> --json`
- **THEN** stdout is one JSON document with `schemaVersion` 1
- **AND** it lists each required check with its source, `redKinds` as the kinds for which a red may be recorded, each human decision, and any problems
- **AND** nothing is written

### Requirement: Advisory checks are disclosed
The work packet, the reviewer packet, the run request, and `idefactory requirements` SHALL list advisory checks apart from required ones, each with its reason and how to promote it. `idefactory requirements --json` SHALL keep `schemaVersion` 1 and add an `advisory` list and a per-check `basis`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Packet lists advisory checks
- **WHEN** a packet is rendered for an item with advisory checks
- **THEN** it has an `Advisory checks` line that names each kind and says it is not enforced
- **AND** it says a human promotes a check by listing it in the task's `factory` block

#### Scenario: Run request separates the lists
- **WHEN** run requests an agent step for an item with advisory checks
- **THEN** the request's `checks` holds the required kinds only
- **AND** a separate field holds the advisory kinds

#### Scenario: Requirements document
- **WHEN** the user runs `idefactory requirements <change> <task> --json` for an item with advisory checks
- **THEN** the document lists them under `advisory` with `basis` `inferred`
- **AND** each required check has a `basis` of `explicit` or `registered`
- **AND** nothing is written
