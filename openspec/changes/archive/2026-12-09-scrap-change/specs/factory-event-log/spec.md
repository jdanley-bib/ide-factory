# factory-event-log Spec Delta

## ADDED Requirements

### Requirement: Change scrap events carry codes, ids, and boolean flags only
A successful mutating `idefactory scrap` SHALL append `blocked.resolved` control events (with `resolution: "scrapped"`) for open stops on `<change>`, and one `change.scrapped` control event naming `type`, `time`, `change`, `by`, plus `activeLockout: true` when a lockout is active and `branchRetained: true` when local `factory/<change>` was kept. It SHALL NOT include `--reason` text, paths, or file contents.

#### Scenario: Scrap event omits reason text and records active lockout and retained branch flags
- **WHEN** `idefactory scrap <change> --by alice --reason "secret rationale" --confirm` succeeds while an active lockout and local `factory/<change>` branch both exist
- **THEN** `.factory/observability/events.jsonl` gains one `change.scrapped` event with `change`, `by: "alice"`, `activeLockout: true`, and `branchRetained: true`
- **AND** the event omits the reason text and file contents

#### Scenario: Open blocked stops are marked resolved as scrapped
- **WHEN** `<change>` has an open blocked stop in `.factory/observability/events.jsonl` and is scrapped
- **THEN** the event log gains a `blocked.resolved` event for `<change>` with `resolution: "scrapped"`

### Requirement: Cleared scrapped branch is recorded
When `board claim`, `sync-tasks`, or `run` observes that a previously retained local `factory/<change>` branch no longer exists, it SHALL append one `scrap.branch-cleared` control event naming `type`, `time`, and `change` only.

#### Scenario: Branch cleared event content
- **WHEN** a retained `factory/<change>` branch is deleted and `sync-tasks <change>` runs
- **THEN** `.factory/observability/events.jsonl` gains one `scrap.branch-cleared` event naming `change` and omits git output or paths
