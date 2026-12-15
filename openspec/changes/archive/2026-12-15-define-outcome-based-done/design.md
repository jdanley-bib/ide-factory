# Design: Define an outcome-oriented definition of done

## Context

See `proposal.md` for motivation. Current state this builds on:

- Completion (`src/lib/complete.mjs`) requires an `accepted` attempt, passing required checks bound to a clean HEAD, distinct implementer/reviewer identities, tier completion gates (`src/lib/risk-gates.mjs`), method acceptance, and — since `add-po-acceptance-gate` (#101, merged) — the outcome gate (`evaluateOutcomeGate` in `src/lib/po-acceptance.mjs`), all before the finalization journal is persisted (`src/lib/finalization-recovery.mjs`). The outcome gate is the placement precedent: evaluated pre-journal only when no journal exists, refusal classified and naming the resolving command, resume path frozen.
- PO verdicts and human acceptances are append-only attempt evidence (`attempt.evidence.poAcceptance` / `humanAcceptance`), read as latest-verdict plus digest-matched human acceptance, with staleness from demo status and the criteria snapshot. `evaluateOutcomeGate` conflates "gate enabled for this tier" with "records satisfy the gate"; a definition-of-done `po-acceptance` item needs the second half on its own, because a project may declare the item for a tier whose `outcomeAcceptance` boolean is `false` or whose project has no `tiers.json`.
- Tier configuration (`src/lib/risk-tiers.mjs`) is the loader precedent: `readTiersConfig` returns `{ exists, config, error }` and fails closed with errors naming `.factory/tiers.json` and the tier; `resolveEffectiveTier` resolves a work item's tier from explicit tier, path rules, or profile fallback. `doctor` (`src/lib/govern.mjs`) surfaces the loader error and per-item policy problems for open items.
- Install scaffolding (`src/lib/install.mjs` `STATE_FILES`, `templates/factory/tiers.json`) is the precedent for shipping a new `.factory/*.json` config, and absence of `tiers.json` disabling tier gates is the precedent for absence of this file disabling this gate.
- No `definition-of-done` config, command, or spec exists anywhere in the repo today (confirmed by search and `openspec list --specs`).

## Goals / Non-Goals

**Goals:**

- Let a project declare done items per tier in `.factory/definition-of-done.json`, mixing CLI-derived items (reusing PO acceptance records, declared paths, archive state) with manual items satisfied by an append-only recorded confirmation on the attempt.
- Refuse `complete` before the finalization journal when a declared `complete`-time item for the effective tier is unmet, naming every missing item and its resolving command; judge `T0` against the `T0` list only.
- Validate the config in `doctor` (fail closed, naming file/tier/item) and explain missing items there, so the list is discoverable without trial-and-error `complete` runs.

**Non-Goals:**

- Instrumenting metrics, deploying behind flags, writing release notes, updating trackers, archiving changes, or syncing specs — this change checks/records only (see `proposal.md` Out of scope).
- Reading tracker/forge state through any API: `tracker-updated` is an attestation with a recorded value (e.g. the tracker reference/state), not a CLI-verified remote read.
- Judging outcomes: the demo item reuses `po-acceptance-gate` records; no new verdict semantics.
- Imposing any mandatory item: with no file, or an empty tier list, completion criteria are exactly today's.

## Decisions

### 1. New `src/lib/definition-of-done.mjs`; loader mirrors `readTiersConfig`

`readDefinitionOfDoneConfig(project)` returns `{ exists, config, error }` following `readTiersConfig` in `src/lib/risk-tiers.mjs`. Validation: file is a JSON object; `schemaVersion` is `1` (any other value, including absent, is an error naming the file); `tiers` is an object whose keys are valid tier ids (`TIER_ORDER`); each tier holds an `items` array; each item is an object with a non-empty unique-per-tier `id`, a `kind` of `manual` or `derived`; a derived item's `source` is one of `po-acceptance`, `path`, `change-archived`; a `path` item's `path` is a non-empty project-relative string with no `..` segment or absolute prefix; `when`, when present, is `complete` or `after-complete` (default `complete`). Invalid values of known fields fail closed naming file/tier/item; unknown extra fields are ignored, matching the tiers loader's tolerance of e.g. `label` annotations.

- **Alternative considered**: putting the list inside `.factory/tiers.json` as a per-tier `definitionOfDone` array. Rejected: the issue names a dedicated `.factory/definition-of-done.json`; a separate file keeps tier check/review configuration and the project's done declaration independently editable, and absence of the new file reads naturally as "nothing declared".

### 2. `confirm-done` is a new top-level command; records live on the attempt

`idefactory confirm-done <attemptId> --item <id> --by <id> --value <text> [--note <text>]` appends `{ item, by, value, note?, time }` to `attempt.evidence.definitionOfDone[]`, mirroring demo/PO evidence. The module resolves the attempt's work item and effective tier (`resolveEffectiveTier`), then requires: the item id is declared for that tier, its `kind` is `manual`, `--value` is non-empty, and `--by` differs from `implementerId` (proposed default — Open Question 3). Callers never supply `time` or digests. The command is mutating (writer lease, HALT check) with help in `src/lib/command-help.mjs` and an authority gate in `src/lib/authority.mjs` at the `independent`/`identity` level, as `accept-outcome` uses.

- **Alternative considered**: recording manual confirmations as check evidence through the checks registry. Rejected: check records are CLI-issued results bound to a command digest and clean HEAD; a human attestation ("tracker item moved to Done") is not a CLI-run check, and shoehorning it into `checks.json` would fake the issuer.
- **Alternative considered**: storing confirmations beside approvals in `.factory/approvals/`. Rejected for the same reason `po-acceptance.mjs` rejected it: the record is evidence about one attempt, must travel with the attempt file (packets, scrap collection), and approvals storage is for scoped human authorization tokens with lifetimes.

### 3. Evaluation is keyed by `kind`/`source`; ids are project labels

The CLI never special-cases item ids — `metric-and-baseline-recorded` means something only because the template/config declares it. Derived evaluation by `source`:

- `po-acceptance`: latest PO verdict is `ACCEPT`/`ACCEPT_WITH_FOLLOWUP`, a human acceptance digest-matches it, and it is not stale. This needs the record-satisfaction half of `evaluateOutcomeGate` extracted (or reimplemented against the same helpers in `src/lib/po-acceptance.mjs`) without the `outcomeAcceptance` tier-enabled check, and without changing any `po-acceptance-gate` behavior.
- `path`: `fs.existsSync` on the declared project-relative path. At `complete` time the worktree is already required clean for checks, so existence is existence at the source revision being completed.
- `change-archived`: some entry under `openspec/changes/archive/` equals the change id or ends with `-<changeId>` (the dated-archive naming precedent, e.g. `2026-12-15-add-po-acceptance-gate`).

Manual evaluation: at least one `attempt.evidence.definitionOfDone` record with the item id. The evaluator returns the full missing list with a resolving hint per item (the `confirm-done` command for manual items; `accept-outcome`/`accept` for `po-acceptance`; the declared path for `path`; the archive action for `change-archived`).

### 4. `when` partitions items; the template keeps `change-archived` after completion

Items default to `when: "complete"`. The scaffolded `templates/factory/definition-of-done.json` proposes (proportional to the existing per-tier defaults for checks/`planReview`/`outcomeAcceptance`):

- `T0`: no items.
- `T1`: `demo-accepted` (derived, `po-acceptance`), `metric-and-baseline-recorded` (manual), `tracker-updated` (manual).
- `T2`: the `T1` list plus `flag-recorded` (manual) and `release-note-present` (derived, `path: "CHANGELOG.md"`).
- `T3`: the `T2` list plus `change-archived` (derived, `source: "change-archived"`, `when: "after-complete"`).

`change-archived` as `after-complete` in the template is a deadlock-avoidance decision, not an oversight: archiving normally happens after the work completes (and in consumer projects, after merge), so a `complete`-time archive requirement would make the item unreachable in the normal order or force reordering archive before `complete` whole-flow. Projects that genuinely archive before completion can declare `when: "complete"` knowingly. This is Open Question 1.

### 5. Evaluation sits in `complete` beside the outcome gate; `doctor` reuses the evaluator

In `completeWorkItem` (`src/lib/complete.mjs`), when no journal exists, after `evaluateOutcomeGate` and before `runJournaledFinalization`, evaluate the declared items for the effective tier. Refusal is one `BlockedError` (`definition-of-done-unmet`) listing every missing `complete`-time item with its hint, matching the multi-failure style of `assertChecksPassed`; an invalid config refuses classified (`definition-of-done-invalid`) naming the loader error. Nothing is journaled, so refusal and recovery follow the `recoverable-finalization` delta in this change. On resume (journal exists) items are not re-evaluated — the frozen journal is authoritative, as with the outcome gate (Open Question 8).

`doctor` (`src/lib/govern.mjs`) calls the same loader/evaluator: invalid config → error naming file/tier/item (doctor exits non-zero); for each unfinished work item with a latest `accepted` attempt, unmet `complete`-time items are named with their hints; for each done work item, unmet `after-complete` items are named. Proposed severity for missing items (as opposed to invalid config) is warning, so `doctor` explains without failing setup health checks for ordinary in-flight work (Open Question 6). Absent file → no definition-of-done output at all.

### 6. Install scaffolding follows the `tiers.json` precedent

Add `templates/factory/definition-of-done.json` and list `definition-of-done.json` in `STATE_FILES` in `src/lib/install.mjs`, so init (and upgrade, by the same sync) scaffolds it. Existing projects that upgrade therefore gain a file — and with it enforced `T1`+ items — which deserves an explicit answer before implementation (Open Question 7); the safe variant is init-scaffolding only, with upgrade leaving the file opt-in.

## Risks / Trade-offs

- **[Risk] Checkbox theater: manual confirmations recorded carelessly** → Mitigation: record requires confirmer identity distinct from the implementer (proposed), a non-empty value, and is append-only on the attempt; template prefers derived items wherever the CLI can verify (demo, release-note path, archive). Residual risk is accepted — the issue requires manual items to exist; the gate makes them visible and attributable, not incorruptible.
- **[Risk] `change-archived` misdeclared as `complete`-time deadlocks completion** → Mitigation: template defaults it to `after-complete`; `doctor` explains the state after done. If a project declares it `complete`-time, refusal names the item and the archive step explicitly.
- **[Risk] Upgrade scaffolding suddenly enforces items on existing projects** → Mitigation: rollback is deleting or emptying the file (records stay harmlessly on attempts); Open Question 7 decides whether upgrade scaffolds at all before implementation.
- **[Risk] `doctor` noise on every in-flight item** → Mitigation: missing-item reports are warnings, attempt-scoped items are reported only when an accepted attempt exists to judge them against, and absent file reports nothing.
- **[Risk] Derived `po-acceptance` item double-gates or diverges from the outcome gate** → Mitigation: single source of truth — reuse the PO record reads/staleness so both gates agree; the item adds enforcement for tiers/projects where `outcomeAcceptance` is off, it does not re-judge.

## Migration Plan

No data migration: confirmations are a new optional `attempt.evidence` field; older attempts without it read as unconfirmed. New installs scaffold `definition-of-done.json` from the template; existing projects are unaffected until the file appears (init/upgrade per Open Question 7). Rollback per project: empty the tier lists or remove the file — `complete` returns to today's criteria and confirmation records remain on attempts, ignored.

## Open Questions

Resolved 2026-12-15: Jason approved the proposed defaults below for all eight questions, which is what the specs encode.

1. **Archive timing**: template declares `change-archived` as `after-complete` (proposed) because archive normally follows completion — or should the issue's list block `complete` literally, accepting an archive-before-complete ordering change? (Proposed default: `after-complete`.)
2. **Template tier defaults**: `T0` empty; `T1` = demo-accepted + metric-and-baseline-recorded + tracker-updated; `T2` adds flag-recorded + release-note-present (`CHANGELOG.md` path); `T3` adds change-archived — or a leaner/different default set? (Proposed default: as listed in Decision 4.)
3. **Confirmer identity**: `--by` must differ from the implementer (proposed, mirroring `accept-outcome`), or may the implementer record factual confirmations (tracker updated, baseline value) under their own identity? Should policy-version-2 projects require a verified principal for confirmations? (Proposed default: distinct identity, no principal requirement.)
4. **Metric baseline shape**: free-text non-empty `--value` (proposed, e.g. `"activation rate baseline 12%"`), or structured metric/baseline fields the CLI can require to be present and numeric? (Proposed default: free text; the issue's criterion is that a recorded baseline is *named when absent*, not parsed.)
5. **Absent file**: silently disables the gate (proposed, `tiers.json` precedent), or should `doctor` warn "no definition of done declared" when `tiers.json` exists? (Proposed default: silent.)
6. **Doctor severity for missing items**: warnings (proposed) so in-flight work does not fail health checks, or errors like the check-report blocking rows? Invalid config is an error under either reading. (Proposed default: warnings.)
7. **Upgrade scaffolding**: scaffold the template on upgrade into existing projects via `STATE_FILES` (proposed by precedent, but immediately enforcing on `T1`+ items), or init-only so existing projects opt in by adding the file themselves? (Proposed default: follow the `tiers.json` precedent unless directed otherwise.)
8. **Resume after journal**: items evaluated only pre-journal and not re-evaluated on resume (proposed, outcome-gate precedent) — or should a confirmation voided after journaling stop a resumed completion? Confirmations are append-only, so nothing can be voided; the question is only whether later *derived* state (e.g. demo going stale) should re-block. (Proposed default: not re-evaluated.)
