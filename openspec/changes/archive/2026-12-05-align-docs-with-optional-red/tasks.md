# Tasks

## 1. Fix the statements

- [x] 1.1 Rewrite README step 5 of "How a change gets built" so completion requires a passing CLI record for every required check at the current clean HEAD and a reviewer who differs from the implementer, with no red condition, and remove `red-missing` from the README's list of live invariants; verify with `rg -n "recorded red|red failure|red-missing" README.md` showing no mandatory-red statement and no live `red-missing`, and by reading step 4 and step 5 together for agreement.
- [x] 1.2 Fix rule 2 in `templates/factory/governance.md` to read "The IDE session the human opened is the only model budget."; verify with `rg -n "(^|[^a-zA-Z])he IDE session" templates` returning nothing and `rg -n "The IDE session the human opened" templates/factory/governance.md` returning rule 2.

## 2. Governance as a generated file

- [x] 2.1 Add the `.factory/governance.md` entry to `renderAdapters` in `src/lib/adapters.mjs` for every layout, remove `governance.md` from `STATE_FILES` and fix `plannedState` in `src/lib/install.mjs` so the sync is the only writer; verify with tests in `test/adapters-render.test.mjs` and `test/install.test.mjs` that init writes the file and records its digest, that an empty tool selection still writes it, that a dry-run init lists it, and that doctor still finds it.
- [x] 2.2 Extend `scripts/build-adapter-history.mjs` to collect `.factory/governance.md` and rerun it so `templates/adapter-history.json` holds past governance renderings; verify with a test in `test/adapter-history.test.mjs` that the table has an entry for `.factory/governance.md` and that the committed table matches what the script produces.
- [x] 2.3 Test the protection: in `test/adapter-ownership.test.mjs` cover a missing file (created), an unmodified older rendering with no manifest entry (updated), custom content (unchanged, preserved, incoming copy and diff staged, exit 3, pin and replace commands printed), `upgrade --replace .factory/governance.md` (replaced with a backup), a pinned file, and `--dry-run` writing nothing; verify with `node --test test/adapter-ownership.test.mjs` passing.
- [x] 2.4 Update `README.md` where it describes `init` and `upgrade`, and the `idefactory help upgrade` text if it lists what upgrade refreshes, to say governance is managed like the other generated files and how to keep a custom copy; verify with `node src/cli.mjs help upgrade` and `node --test test/readme-adapters.test.mjs test/command-help.test.mjs` passing.

## 3. Gate freeze in the instruction section

- [x] 3.1 Add the gate-freeze statement to `templates/fragments/instructions.md`, rerun `node scripts/build-adapter-history.mjs`, and run `node src/cli.mjs upgrade` in this repository so `AGENTS.md` and the other instruction files carry it; verify with a test that init `--tools copilot` puts the statement inside the markers of `AGENTS.md` and `.github/copilot-instructions.md`, that an unmodified earlier section is updated, that an edited section is preserved, and that text outside the markers is unchanged.

## 4. Conformance test for red

- [x] 4.1 Add `test/red-statements.mjs` holding the shared phrase list and a `findRedRequired(text)` function, and make `test/red-not-required-text.test.mjs` import it; verify with `node --test test/red-not-required-text.test.mjs` passing.
- [x] 4.2 Add `test/docs-agree-on-red.test.mjs` that checks governance rules 12 or 13 say red is optional, scans the README, the skill, command, charter, and rule templates, and the installed skill and rule copies, asserts rule 2 of the template, and asserts the old step 5 sentence is flagged and an "optional" sentence is not; verify with `node --test test/docs-agree-on-red.test.mjs` passing, and by temporarily restoring the old step 5 sentence in `README.md` and seeing the test fail naming `README.md` and the line.

## 5. Proposal outcome and cost

- [x] 5.1 Add a second `proposal` rule to `openspec/config.yaml` that a proposal adding a gate, check, or lockout states the friction or outcome it serves and the cost it adds, under a `## Outcome and cost` section; verify with `npx openspec instructions proposal --change align-docs-with-optional-red --json` including the rule text.
- [x] 5.2 Add `test/proposal-outcome.test.mjs` that requires the section in every active proposal whose `.openspec.yaml` `created` is on or after 2026-12-05 or unreadable, accepts either an outcome and cost or a no-gate statement, exempts earlier proposals, and asserts the rule text is in `config.yaml`; verify with `node --test test/proposal-outcome.test.mjs` passing, with a fixture proposal missing the section failing, and with the twelve existing open changes unaffected.

## 6. Integration

- [x] 6.1 Run `npm test` and `npx openspec validate align-docs-with-optional-red --strict`; verify both exit zero.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
