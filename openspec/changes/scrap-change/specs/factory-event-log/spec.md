# factory-event-log Spec Delta

## ADDED Requirements

### Requirement: Change scrap events carry codes and ids only
A successful mutating `idefactory scrap` SHALL append `blocked.resolved` control events (with `resolution: "scrapped"`) for any open blocked stops on `<change>`, and one `change.scrapped` control event naming `type`, `time`, `change`, and `by`. It SHALL NOT include the `--reason` text, file paths, or file contents.

#### Scenario: Scrap event omits reason text
- **WHEN** `idefactory scrap <change> --by alice --reason "secret rationale" --confirm` succeeds
- **THEN** `.factory/observability/events.jsonl` gains one `change.scrapped` event with `change` and `by` equal to `alice`
- **AND** the event omits the reason text and file contents

#### Scenario: Open blocked stops are marked resolved as scrapped
- **WHEN** `<change>` has an open blocked stop in `.factory/observability/events.jsonl` and is scrapped
- **THEN** the event log gains a `blocked.resolved` event for `<change>` with `resolution: "scrapped"`
