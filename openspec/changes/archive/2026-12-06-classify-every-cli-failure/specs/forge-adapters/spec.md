## MODIFIED Requirements

### Requirement: Forge configure
`idefactory forge configure --provider github` SHALL store the GitHub provider. `idefactory forge configure --provider azure-devops` SHALL require an organization, project, and repository, SHALL store the transport (`mcp` by default, or `az`) and the target branch (`main` by default), and SHALL write nothing without the required values. Any other provider SHALL fail. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Azure without repository
- **WHEN** forge configure runs for `azure-devops` without a repository
- **THEN** the command exits non-zero and config is unchanged
