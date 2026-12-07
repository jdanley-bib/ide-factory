## MODIFIED Requirements

### Requirement: Configure writes board settings
`idefactory board configure` SHALL write `board` into `.factory/config.json` with the transport (`mcp` by default, or `az`), the organization, project, work item type, tag, change field, branch field, run URL field, and state names, filling defaults for omitted values. It SHALL fail without an organization or project and SHALL write nothing then. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Defaults are filled
- **WHEN** board configure runs with an organization and a project only
- **THEN** config stores transport `mcp`, work item type `User Story`, tag `factory`, change field `Custom.OpenSpecChange`, and ready state `Ready for Factory`
