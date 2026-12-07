# Proposal

## Why

Agents cannot reliably recover from CLI failures that carry only free text or the code `unclassified`. The issue reports 40 such events in a consumer log, including 22 attempt-transition failures, leaving agents without an actionable actor or retry guidance.

## What Changes

- Inventory error paths in `src/lib` and the CLI entry and dispatch code, and map each failure to a documented blocked-state or usage code.
- Give non-zero outcomes consistent classified text and `--json` output, including actor, recovery guidance, and retry safety, without changing exit codes or zero-exit output except for help documentation about failure codes and audit events.
- Record classified `command.error` events without sensitive error text, and count only genuinely unclassified historical failures in insights.
- A non-zero read-only command may append that event in an initialized project, but changes no operational state; successful read-only commands leave no file changes. `attempt repoint` preview and the `tools add`, `tools remove`, and `tools set` dry runs retain their existing writer leases and held-lease refusals. Existing blocked-stop events and records remain where required and stay deduplicated.
- Preserve existing required retry and recovery state changes on failed mutating commands, including verification failure diagnostics, retry counts and session closure, and the capped review-rejection retry count. Classification adds no new operational-state changes.
- Preserve existing partial progress on failure: init and upgrade may apply nonconflicting adapter work and stage conflict files before exit 3; reflect submit may have already published and recorded earlier issues when a later submission fails.
- Add conformance coverage for non-zero CLI outcomes, including usage, attempt transitions, and unexpected failures.
- Keep existing recovery commands and authority rules; do not invent new recovery commands or rewrite historical events.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `blocked-states`: Classify CLI failures, provide consistent, truthful recovery and retry guidance, and retain existing required retry and recovery state changes on failure.
- `factory-event-log`: Record classified command failures without leaking error content.
- `cli-help`: Document the failure codes and their text and JSON contracts.
- `adapter-ownership`, `attempt-abandonment`, `attempt-ownership`, `autonomy-measurement`, `board-projection`, `factory-read-model`, `forge-adapters`, `guided-build`, `guided-setup`, `human-governance`, `ide-tool-selection`, `operation-recovery`, `performance-insights`, `red-evidence-exceptions`, `red-invalidation`, `reflection-sharing`, `risk-gates`, `self-reflection`, `shared-team-state`, `transition-preflight`, `verification-evidence`, and `writer-lease`: Preserve existing no-operational-write conditions while allowing the classified failure event and existing deduplicated blocked-stop records where required.

## Impact

The CLI dispatcher, error definitions, blocked-state table, event logging, insights, help, and their tests and documentation are affected. Existing consumers of error output and event analytics need to handle classified codes. No new runtime dependency is planned.

## Outcome and cost

The conformance check detects newly unclassified failure paths before release, addressing the reported 40 unclassified events. Its cost is maintaining representative failure cases and running the check in the test suite. This adds no runtime gate or lockout.
