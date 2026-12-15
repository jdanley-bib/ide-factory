# Proposal

## Why

Upgrade already preserves customized generated adapter files (`.factory/adapters.json`), but the team-state files shipped since a legacy project was initialized are not migrated: `upgrade` warns that roles are missing or roster files differ and suggests `idefactory init --force-roster`, which overwrites charters, `team.md`, and `routing.md`; `.factory/tiers.json` is only written by init; and a changed `reflection.share` default is only disclosed. The `require-profile-checks-before-review` change showed the failure mode — a new `cli` profile shipped in the template while release notes told users to add it by hand. Existing projects need a reviewable plan that adopts the new roles, tiers, product files, and config keys with no silent changes and no edits to customized files.

## What Changes

- Add `idefactory upgrade --plan-migrations`: prints a diff-like plan of the proposed additions (missing role charter/history files, missing `.factory/product/` files, a missing `.factory/tiers.json`, and absent config keys such as `reflection.share` and missing entries in `.factory/profiles.json`) and writes nothing — no files, manifest, ledger entry, or `.factory/upgrade/` run directory.
- Add `idefactory upgrade --apply-migrations`: creates only the absent additions from the shipped templates, never edits an existing customized file (an existing file's bytes and existing JSON key values are preserved), records each applied addition in the ledger, and is idempotent — a second run writes nothing. Existing `.factory/team.md` and `.factory/routing.md` are not rewritten; drift in them is reported, and `--force-roster` remains the existing explicit refresh path.
- Absent `reflection.share` is added only as `undecided` (the value an absent key already means); a recorded `on` or `off` is never changed by a migration, and the existing interactive upgrade prompt is unchanged.
- Document how a legacy project (no recorded tool selection) moves to a `tools` selection with `idefactory tools set`, in the README and the `upgrade` help text; no migration changes a project's tool selection.
- Out of scope: changing customized files; rewriting existing roster files (`team.md`/`routing.md`), existing charters, product files, tiers, or config values; running `--force-roster`, `--force`, or `--replace` implicitly; changing adapter sync behavior; recording or changing a tool selection.

## Outcome and cost

No new gate, check, or lockout is added: `--plan-migrations` previews and `--apply-migrations` is an explicitly requested command, so adoption stays opt-in. It serves the observed friction that legacy projects (for example Trader, initialized before `selectable-ide-tools`, with no recorded selection) miss new roles, tiers, and defaults unless a human hand-adds them or runs the overwriting `--force-roster`. The cost is a migration catalog to keep in step with the templates, a plan/apply surface in the `upgrade` command and its help, and documentation for the `tools set` step.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `adapter-ownership`: the upgrade preview surface grows migration additions that obey the same never-overwrite-customized-bytes rule, without changing adapter classification, conflict staging, or exit codes for generated files.
- `project-install`: upgrade gains a planned, opt-in migration path for team-state additions (role files, product files, `tiers.json`, absent config/profile keys) that plain upgrade currently only warns about or scaffolds silently, plus the documented `tools set` step for legacy layouts.
- `shared-team-state`: a legacy project can gain the agent files of roles added since its install (for example `product-owner`) by applying migrations, while existing roster files and charters stay byte-for-byte unchanged and drift warnings continue to name anything not migrated.

## Impact

Likely implementation areas are `src/lib/install.mjs` (migration catalog, plan, and apply on top of `upgradeProject`/`writeProductContextTemplates`), `src/lib/run.mjs` (the `upgrade` flags and their output), and `src/lib/command-help.mjs` (help text), with the catalog derived from the existing template inventories (`ROLES`, `PRODUCT_CONTEXT_FILES`, `STATE_FILES`, and the templates under `templates/factory/`) rather than a second hand-kept list where the templates already enumerate the files. The existing `writeShareSetting` merge in `src/lib/reflection-consent.mjs` is the precedent for adding an absent `reflection.share` key without touching other config values. Tests are expected in `test/install.test.mjs`, `test/state-upgrade.test.mjs`, and `test/reflection-install.test.mjs` or a new focused upgrade-migrations test, following the hermetic throwaway-project patterns already there. No change to `.factory/` execution queues is required by this proposal itself.
