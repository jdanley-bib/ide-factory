## MODIFIED Requirements

### Requirement: Non-interactive setup does not guess
When standard input is not a terminal and the test decision or the governance mode is missing, `idefactory setup` SHALL write nothing, SHALL exit non-zero, and SHALL print the missing answer together with a command that supplies it. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Missing answers without a terminal
- **WHEN** setup runs without a terminal and omits the governance mode
- **THEN** it writes no config
- **AND** the exit code is non-zero
- **AND** the output names the missing governance mode and a command that supplies it

### Requirement: Strict governance
When the human selects strict governance, setup SHALL require a non-empty verifier argv, SHALL set the governance policy version to 2, and SHALL store that verifier argv. If the verifier argv is missing, setup SHALL write no governance change. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Strict selection stores the verifier
- **WHEN** setup completes with governance mode strict, a confirmed test argv, and verifier argv `node`, `scripts/verify-principal.mjs`
- **THEN** the config records policy version 2
- **AND** the principal verifier argv is `node`, `scripts/verify-principal.mjs`

#### Scenario: Strict without a verifier writes nothing
- **WHEN** governance mode is strict and no verifier argv is given
- **THEN** setup writes no policy version change
- **AND** the exit code is non-zero
