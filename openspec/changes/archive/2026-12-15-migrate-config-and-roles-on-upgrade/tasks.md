# Tasks

## 1. Migration catalog and read-only plan

- [x] 1.1 Add a read-only migration catalog in `src/lib/install.mjs` (or a sibling module it calls) deriving file additions from `ROLES`, `PRODUCT_CONTEXT_FILES`, and `tiers.json`, plus the explicit JSON rules for absent `reflection.share` and absent shipped profile entries, each item carrying `add`/`present`/`skipped` status. Verify with a test asserting the catalog covers every template role file, product file, and shipped profile key, and that a missing `product-owner` role, missing `tiers.json`, and missing product files appear as `add` on a synthetic legacy project.
- [x] 1.2 Wire `idefactory upgrade --plan-migrations` in `src/lib/run.mjs` to print the human plan and, with `--json`, one JSON document carrying the migrations list; reject `--plan-migrations --apply-migrations` together as invalid usage before any write. Verify with CLI tests hashing the whole throwaway project (files, manifest, and ledger) before and after a plan run and asserting no change, plus a test parsing the `--json` output as a single document.

## 2. Applying migrations

- [x] 2.1 In `src/lib/install.mjs`, apply file additions only when the target path is absent (re-checked at write time) and leave every existing file byte-for-byte unchanged, including existing `team.md`, `routing.md`, charters, product files, and `tiers.json`. Verify with the acceptance test: a customized reviewer charter is byte-for-byte unchanged after apply while the product-owner charter and history are created from the templates, and an existing `tiers.json` is reported `present`.
- [x] 2.2 Extend the `reflection-consent.mjs` merge precedent so absent JSON keys are added without changing existing values: `reflection.share` only as `undecided` (never `on`; a recorded `on`/`off` is `present`), missing shipped entries added to `.factory/profiles.json`, and a malformed JSON target reported `skipped` with its reason while other additions still apply. Verify with tests for the absent-key, recorded-`on`, missing-`cli`-profile, and malformed-JSON cases, asserting untouched sibling keys and values.
- [x] 2.3 Wire `idefactory upgrade --apply-migrations` into the normal upgrade run in `src/lib/run.mjs`/`src/lib/install.mjs`: `--dry-run` reports would-add items and writes nothing, roster-drift warnings still print, and exactly one ledger entry with `migrationsCreated` is appended only when a migration addition was applied. Verify with CLI tests covering apply recording, dry-run writing nothing (whole-project hash unchanged), and the interactive share answer taking precedence over the catalog item.

## 3. Idempotency, adapter interplay, and documentation

- [x] 3.1 Make a second `--apply-migrations` run write nothing — no created or edited file, no manifest change, no new ledger entry — and report every catalog item `present`. Verify with a test hashing the whole throwaway project tree (including `.factory/ledger.jsonl`) across the second run.
- [x] 3.2 Confirm migrations do not alter adapter outcomes: a preserved adapter file during `--apply-migrations` stays unchanged with its staged incoming copy and diff and the conflict exit code, while applied migrations are still reported; a clean sync matches a plain `upgrade` run. Verify with tests in the adapter-ownership style (or the new migration test file) for both cases.
- [x] 3.3 Document the flow: add the migration flags to the `upgrade` help in `src/lib/command-help.mjs` and a short upgrade-migrations passage in `README.md` (near the existing legacy-layout/`tools set` paragraph) saying a legacy project records its selection with `idefactory tools set <tool>... | none` and that migrations never change the selection. Verify with the existing help/README agreement tests passing and a grep showing both flags and `tools set` named in help and README; add a CLI test that the plan names the legacy layout and `--apply-migrations` leaves the recorded selection byte-for-byte unchanged.

## 4. Integration verification

- [x] 4.1 Run the focused install/upgrade/reflection test files, then the full suite. Verify `npm test` passes (or, if the full run is impractical in the environment, the focused files pass and the exceptions are reported with their output).
- [x] 4.2 Validate this change after implementation. Verify `openspec validate migrate-config-and-roles-on-upgrade --strict` passes clean.
