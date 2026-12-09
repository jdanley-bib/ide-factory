# Spec Delta

## ADDED Requirements

### Requirement: Triage approval stop
The `triage-approval-required` stop SHALL have retry class `only-after-change`, actor `human`, and level `human`. Its first recovery option SHALL be `triage-approve` (`idefactory triage approve {change} --approver <id> --decision <fix|no-fix> --note "<why>"`) with authority `human`, followed by the read-only `triage-status` option with authority `agent` and `resolves: false`.

#### Scenario: Triage approval report
- **WHEN** a `triage-approval-required` report is built for a triaged change
- **THEN** the actor and level are `human` and the retry class is `only-after-change`
- **AND** the first supported resolving option is `triage-approve`

#### Scenario: Live resolution after human triage approval
- **WHEN** an open `triage-approval-required` stop exists and a human runs `idefactory triage approve` for that change
- **THEN** the open stop is marked resolved with resolution kind `triage-approval`

### Requirement: Triage failure codes are classified
`triage-packet-invalid`, `triage-state-conflict`, and `triage-record-missing` SHALL be documented codes in the failure catalog with retry class `only-after-change`, so triage CLI failures report a classified code, actor, retry class, and recovery guidance in both text and `--json` output.

#### Scenario: Invalid triage packet error with json
- **WHEN** `idefactory triage record` fails schema validation with `--json`
- **THEN** stdout is one JSON object with invariant code `triage-packet-invalid` and retry class `only-after-change`
