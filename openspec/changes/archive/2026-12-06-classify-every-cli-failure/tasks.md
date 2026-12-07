# Tasks

## 1. Classification

- [x] 1.1 Inventory thrown error paths in `src/lib`, `src/cli.mjs`, and dispatch, plus non-throwing non-zero outcomes; map each to a documented blocked-state or usage code, and verify the inventory against source searches.
- [x] 1.2 Implement specific classifications and conservative unexpected-failure handling without bypassing authority or changing existing exit codes; verify focused tests for usage, illegal transitions, evidence gates, and unexpected errors.
- [x] 1.3 Document the code set, actor, retry semantics, and existing recovery commands in CLI help; verify text and JSON help match the implemented codes.

## 2. CLI and events

- [x] 2.1 Normalize classified text and JSON for thrown and returned non-zero outcomes, including early parsing, help errors, and the exit-2 role handoff; verify representative CLI tests preserve diagnostics, exit codes, existing JSON fields, and zero-exit output except for help documentation about failure codes and audit events.
- [x] 2.2 Append one sanitized classified `command.error` for non-zero outcomes in initialized projects while preserving unique existing deduplicated blocked-stop events and per-item reports where required; verify code parity, stop deduplication, secret exclusion, event append warnings, and no project creation outside an initialized project. Verify refusal scenarios preserve operational state except existing required retry and recovery state changes, including verification diagnostics and retry counts, retry-cap session closure, and capped review-rejection retry counts. Preserve existing partial adapter progress and conflict staging on exit 3, and previously published and recorded reflection issues when a later submission fails. Failed read-only commands change no operational state, successful read-only commands leave no file changes, and repoint preview and tools dry runs retain their writer leases and held-lease behavior.
- [x] 2.3 Add a conformance test over representative failure families that fails on a missing or undocumented code or recovery line; verify it detects an intentionally unclassified test case.

## 3. Historical analytics

- [x] 3.1 Filter insights and reflection's unclassified detector to missing or `unclassified` codes, retaining old event data; verify mixed-history, classified-only, and historical-only fixtures and detector tests.
- [x] 3.2 Update user-facing documentation for classified failures, recovery, event limitations, and historical insights; verify examples against CLI output and the relevant help tests.

## 4. Integration

- [x] 4.1 Run the focused CLI, blocked-state, event, help, insights, and reflection tests together and verify that the classified fixture reports zero unclassified failures while historical fixtures still report their original counts.
