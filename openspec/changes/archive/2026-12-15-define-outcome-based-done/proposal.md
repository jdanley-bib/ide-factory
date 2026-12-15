# Proposal: Define an outcome-oriented definition of done

## Why

Done today means evidence at a clean HEAD, passing checks, a different reviewer, and (since `add-po-acceptance-gate`, #101) a human-accepted PO verdict for gated tiers — but `complete` still never asks for the outcome artifacts around the code: no recorded baseline for the slice's outcome metric, no flag recorded for stakeholder use, no tracker update, release note, or archived change is required by anything. In the consumer repository `trader` the archive and `openspec/specs/` are empty, so no change has ever been archived and no living spec exists; a project has no declared, per-tier answer to "what must be true before this slice is done". This change lets a project declare that list in `.factory/definition-of-done.json` and makes `complete` check it for the work item's tier, with `doctor` explaining what is missing.

## What Changes

- New `.factory/definition-of-done.json` (`schemaVersion: 1`): each tier (`T0`–`T3`) declares its list of done items. An item is `{ id, kind: "manual" | "derived", source?, path?, when? }` — manual items are satisfied by a recorded confirmation, derived items are evaluated by the CLI (from existing records or repo state, never caller assertion), and `when` defaults to `complete` (checked by `complete`) or may be `after-complete` (reported by `doctor`, never blocking `complete`). When the file is absent, no items are enforced — the `tiers.json`-absent precedent from `add-po-acceptance-gate`.
- New `idefactory confirm-done <attemptId> --item <id> --by <id> --value <recorded-value> [--note <text>]` command that appends a confirmation record `{ item, by, value, note?, time }` to `attempt.evidence.definitionOfDone` for a manual item declared for the work item's effective tier. Confirming an undeclared item, a derived item, or an unknown attempt writes nothing.
- **BREAKING** `idefactory complete` refuses (classified, naming every missing item and its resolving command) when any `complete`-time item declared for the work item's effective tier is unmet. The refusal happens before any finalization journal or target is written, exactly like the outcome gate, so the item stays unfinished and recoverable. A `T0` item is judged against the `T0` list only.
- Derived item kinds reuse what already exists rather than recording anything twice: `demo-accepted` reads the same PO verdict + human acceptance records as `po-acceptance-gate`; a `path` item verifies its declared project-relative path exists; `change-archived` verifies the change is present under `openspec/changes/archive/`.
- `idefactory doctor` validates `.factory/definition-of-done.json` when present (invalid JSON, unknown tier, duplicate item id, unknown `kind`/`source`/`when`, missing `path` for a path item), naming the file, tier, and item; and explains missing items — `complete`-time items unmet for an unfinished item, and `after-complete` items still missing for a done item — instead of leaving the `complete` refusal to be discovered by trial.
- CLI help, failure-catalog and blocked-state entries, authority gate for `confirm-done`, install scaffolding for the template file, and governance guidance updates.

## Capabilities

### New Capabilities

- `definition-of-done`: the project-declared per-tier done list in `.factory/definition-of-done.json`, manual confirmation records appended to the attempt, CLI-derived evaluation of derived items (demo accepted, declared path present, change archived), `complete` refusing a slice whose declared `complete`-time items are unmet, `doctor` validation of the file and explanation of missing items, and the gate being disabled when the file is absent.

### Modified Capabilities

- `recoverable-finalization`: `complete` evaluates the declared definition-of-done items with the other pre-journal criteria, so a refusal writes no journal, changes no finalization target, and leaves the item resumable by the existing recovery rules once the missing items are recorded; on the journal-resume path the frozen journal stays authoritative and the items are not re-evaluated.

Confirmed against `openspec/specs/` (`openspec list --specs`): no `definition-of-done` capability exists yet; `recoverable-finalization` already owns the rule that `complete` fails closed before the journal/commit point (the outcome-gate requirement from `add-po-acceptance-gate` is the precedent for adding this refusal there). `po-acceptance-gate` is not modified — the `demo-accepted` derived item consumes its verdict and human-acceptance records and adds no new judgment. `risk-tiers` is not modified — the gate consumes the effective tier it already resolves. `human-governance` is not modified — no `tiers.json` field changes, and the `doctor` requirements for this new file are owned by `definition-of-done` itself. `demo-evidence` is not modified.

## Outcome and cost

- **Gate added**: a definition-of-done gate on completion. For tiers whose declared list requires it, a slice is complete only when every `complete`-time item for its tier is satisfied — derived items verified by the CLI, manual items (flag recorded, metric and baseline recorded, tracker updated, release note present) satisfied only by a recorded confirmation naming who recorded what.
- **Observed friction / outcome served**: today "done" can be true with no outcome baseline recorded, nothing deployed for a stakeholder to use, the tracker item and release note untouched, and the change unarchived — and in `trader` that is the observed norm (empty archive, empty `openspec/specs/`). `complete` is the last point where a missing baseline or unrecorded flag is cheap to name; after it, the gap surfaces as a post-release surprise or never. Making the project declare the list per tier keeps the bar proportional (a `T0` list is not a `T1` list) instead of imposing one definition everywhere.
- **Cost added**: one `confirm-done` invocation per manual item per gated attempt (derived items cost nothing extra — the demo item reuses PO acceptance records), plus the one-time authoring of `.factory/definition-of-done.json` per project. A confirmation recorded carelessly costs false assurance, mitigated only partly by requiring a non-empty recorded value and confirmer identity on an append-only record; derived items cannot be asserted by the caller at all. Zero cost for `T0` items under the template's empty `T0` list and for projects without the file.

## Out of scope

- Instrumenting the project's metrics or collecting metric values: confirming "metric and baseline recorded" records the metric name and baseline value; building the instrumentation, dashboards, or post-release outcome measurement (see `record-release-outcomes` / `measure-autonomy`) is not this change.
- Judging the demo against the brief: `po-acceptance-gate` (#101, merged) owns the PO verdict and human acceptance; the `demo-accepted` item here only reads those records.
- Performing the outcome artifacts themselves: deploying behind a flag, writing the release note, updating the tracker, archiving the change, or syncing specs. This change checks and records; those steps keep their own commands and human-request requirements.
- Imposing mandatory items on projects: the CLI enforces whatever list the project declares (the template proposes defaults); a project with no file gets today's completion criteria unchanged.
- Changing tiers, checks, or review rules: `risk-tiers`, `risk-gates`, and the `tiers.json` booleans are consumed, not redefined.

## Impact

- New module `src/lib/definition-of-done.mjs` (config load/validate, per-tier item resolution against the effective tier, item evaluation against attempt records and repo state, confirmation append), wired into `src/lib/complete.mjs` (evaluated with the pre-journal criteria, after the outcome gate), `src/lib/run.mjs` (`confirm-done` as a mutating writer-lease command behind the HALT check), `src/lib/govern.mjs` (`doctor` validation and missing-item explanation), `src/lib/command-help.mjs`, `src/lib/failure-catalog.mjs`, `src/lib/blocked-states.mjs`, and `src/lib/authority.mjs`.
- Install scaffolding: `templates/factory/definition-of-done.json` added to the install file list in `src/lib/install.mjs`, following the `templates/factory/tiers.json` precedent; existing projects gain no file until upgrade/init scaffolds it, and absence disables the gate.
- Guidance: `templates/factory/governance.md` states that done means the declared per-tier items, who records manual confirmations, and that `doctor` explains missing items.
- Tests: unit and CLI tests for config validation (unknown tier/item kind/source/when, duplicate ids, missing `path`), confirmation recording and refusals (undeclared item, derived item, unknown attempt, missing `--value`/`--by`), `complete` refusal naming a missing metric baseline for `T1`, completion when all `T1` items are recorded, `T0` judged against the `T0` list only, absent-file bypass, no journal written on refusal, and `doctor` explanations for invalid config and missing items.
- Depends on #101 (`add-po-acceptance-gate`), closed and present on `main` at authoring time (archived change `2026-12-15-add-po-acceptance-gate` and the `po-acceptance-gate` spec merged in PR #140); builds on the archived `recoverable-finalization` capability.
