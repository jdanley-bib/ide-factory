# Design

## Context

`upgradeProject` in `src/lib/install.mjs` today runs the adapter sync, warns about roster drift (`rosterDriftWarnings`: missing roles or differing `team.md`/`routing.md`/charters, remedy `init --force-roster`), scaffolds missing `.factory/product/` templates on a plain upgrade, and records the `reflection.share` answer when the interactive prompt in `src/lib/run.mjs` asked. `init`'s `writeState` is the only path that writes the rest of `STATE_FILES` — including `.factory/tiers.json` — and the per-role charter/history files, always with write-if-missing except under `--force-roster`. Team-state files are not in the adapter manifest (`templates/adapter-history.json` covers generated adapters, governance, and stop-rules), so they have no recorded baselines or past renderings to plan against. The file inventories already exist as `ROLES` in `src/lib/layout.mjs`, `PRODUCT_CONTEXT_FILES` in `src/lib/product-context.mjs`, `STATE_FILES` in `src/lib/install.mjs`, and the templates under `templates/factory/`.

## Goals / Non-Goals

**Goals:**

- One read-only migration plan that a legacy project can review before anything changes.
- An apply step that only ever creates absent files or absent JSON keys, records what it created in the ledger, and is a no-op the second time.
- No change to adapter classification, the interactive share prompt, roster-drift warnings, or the `--force-roster`/`--force`/`--replace` remedies.

**Non-Goals:**

- Refreshing existing `team.md`, `routing.md`, charters, product files, `tiers.json`, or config values — pristine or customized.
- Sweeping every `STATE_FILES` entry into the catalog (for example `identity/now.md` or `ceremonies.md`); the catalog is the additions named in the proposal, extended deliberately when a future release ships a new team-state file.
- Changing a project's recorded tool selection, or scaffolding consumer CI, openspec, or work state beyond what plain `upgrade` already does.

## Decisions

### Decision: Build the catalog from the existing inventories, plus two explicit JSON rules

A `planMigrations(project)` helper computes the catalog read-only, deriving file additions from `ROLES` (missing `charter.md`/`history.md` per role), `PRODUCT_CONTEXT_FILES`, and `tiers.json`, and JSON-key additions from two explicit rules: absent `reflection.share` in `.factory/config.json` (proposed value `undecided`), and shipped profile entries absent from `.factory/profiles.json` (a missing `profiles.json` file itself is a file addition from the template). Each item is `{ kind, path, key?, value?, status }` with status `add`, `present`, or `skipped` (with a reason). Alternative considered: sweeping all of `STATE_FILES` — rejected as scope creep beyond the issue, since several entries are operational state a legacy project may have chosen not to have.

### Decision: An existing file is never rewritten by a migration, whatever its content

File additions are created only when the path is absent (write-if-missing / exclusive create, re-checked at write time). An existing file is `present`, even if it differs from the template or matches an older rendering. Alternative considered: refreshing pristine team-state files the way the adapter planner replaces unmodified files — rejected because team-state files have no baselines or past-rendering history, so "pristine" cannot be established reliably, and `--force-roster` already exists as the explicit, warned refresh path. This is what keeps a customized reviewer charter byte-for-byte safe while the product-owner charter is added beside it.

### Decision: JSON targets gain absent keys only; malformed JSON is skipped

Applying a JSON item parses the file, adds only the absent keys (preserving every existing key and value, and any sibling keys such as other `reflection.*` settings), and writes the file back only if a key was actually added — the same semantic-preserving merge `writeShareSetting` in `src/lib/reflection-consent.mjs` already performs, generalized to also allow writing `undecided`. A file that does not parse is `skipped` with the reason named, left unchanged, and does not block the other additions; skipped items do not change the exit code, matching how roster-drift warnings report without failing. Alternative considered: exit 3 for a skipped item, like adapter conflicts — rejected because a malformed legacy config is a pre-existing project condition the run surfaces (doctor also reports it), not a conflict this run created.

### Decision: `--plan-migrations` is pure preview; `--apply-migrations` rides the normal upgrade run

`run.mjs` handles both flags in the `upgrade` case before any write, and rejects them together with a classified `invalid-usage` error. `--plan-migrations` computes and prints the catalog (human list, or one JSON document with `--json` when combined with the migration items) and runs no adapter sync, prompt, scaffold, or ledger — nothing is written. `--apply-migrations` runs the existing upgrade flow (adapter sync honoring `--dry-run`/`--force`/`--replace`, the existing share prompt, roster warnings) and then applies the catalog; under `--dry-run` the migration section reports would-add items and writes nothing. In this mode `upgradeProject` applies the catalog itself (including product files) instead of the separate plain-upgrade product scaffolding, so there is exactly one creation path and one ledger record. Alternative considered: a standalone migration command — rejected because the issue names `upgrade` flags and the adapter sync in the same run is what a legacy project expects from `upgrade`.

### Decision: One ledger entry, only when something was created

In migration mode the run appends a single `upgrade` ledger entry carrying the adapter summary and `migrationsCreated`, and only when the adapter sync changed a file or a migration addition was applied; a second `--apply-migrations` run therefore appends nothing and writes nothing. Plain `upgrade` without the new flags keeps its current ledger behavior unchanged. `--plan-migrations` never appends.

### Decision: Legacy tool layout is a note, not a migration

The plan (and the existing drift/setup reporting) names the legacy layout when no selection is recorded, and the README plus `upgrade` help text document recording one with `idefactory tools set <tool>... | none` (`src/lib/tool-command.mjs` already implements and refuses other tool actions until then). No catalog item touches `.factory/tools.json` or any adapter directory; retiring the five legacy adapter directories stays with `tools remove` under the adapter-ownership rules.

## Risks / Trade-offs

- [Catalog drifts from the shipped templates as roles/files are added] → Derive the file list from `ROLES` and `PRODUCT_CONTEXT_FILES` instead of a hand-kept copy, and add a test asserting the catalog covers every template role, product file, and shipped profile key.
- [Adding a JSON key rewrites that file's formatting] → Only rewrite when a key is actually added, preserve values semantically via the existing JSON writers, and never rewrite on the `present` path, so a current project is untouched.
- [Adopting role files without rewriting `team.md`/`routing.md` leaves the roster text behind] → Accepted for this change: the drift warning keeps naming the differing roster files and the `--force-roster` remedy; revisiting pristine roster refresh needs baselines this change deliberately does not invent.
- [Plain `upgrade` still scaffolds missing product files silently] → Pre-existing, documented behavior; the plan recomputes from disk each run, and apply is idempotent, so no double creation is possible.
- [Interactive share prompt racing the `reflection.share` catalog item] → The prompt runs first in the existing flow and writes `on`/`off` when answered; the catalog is computed against the config as it stands at apply time, so an answered prompt makes the item `present`, never overwritten.

## Migration Plan

No data migration is needed to ship this change: the flags are additive on `upgrade`. Adopting projects run `idefactory upgrade --plan-migrations`, review the additions, then `idefactory upgrade --apply-migrations`. Rollback is removing the flags (code revert); files created by an applied migration are ordinary template files, removable by hand or `git revert` of the adopting commit — no migration undo command is added.

## Open Questions

These defaults are assumed in the specs above; Jason should confirm or change them before the apply phase, since each would change the spec scenarios:

- Absent JSON keys: assumed migrations may merge absent keys (`reflection.share: undecided`, missing profile entries) into existing config files. Stricter alternative: existing files are never touched at all, and those keys stay manual.
- Roster text: assumed `team.md`/`routing.md` are never rewritten by migrations, even when they match an older shipped rendering exactly. Alternative: refresh a provably pristine roster file.
- Skipped malformed JSON: assumed reported-and-skipped with the adapter exit code unchanged. Alternative: treat it as a conflict (exit 3) like a preserved adapter file.
- Run shape: assumed `--apply-migrations` also performs the normal adapter sync in the same run. Alternative: migrations only, leaving adapters untouched.
