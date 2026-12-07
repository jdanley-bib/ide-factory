## MODIFIED Requirements

### Requirement: Reflect commands
`reflect list` SHALL print each finding with its status and counts and SHALL NOT write. `reflect preview <fingerprint>` SHALL print the issue body that `submit` would send for that finding and SHALL NOT write. `reflect decline <fingerprint>` SHALL set the status to `declined`, after which `submit` SHALL skip it and `reflect run` SHALL NOT set it to `warranted` again. Each SHALL accept `--json`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Preview
- **WHEN** `reflect preview` runs for a warranted finding
- **THEN** the output is the exact body `submit` would send
- **AND** no file is written and nothing is sent

#### Scenario: Declined stays declined
- **WHEN** a finding is declined and more evidence arrives
- **THEN** its status stays `declined`
