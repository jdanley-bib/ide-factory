# Tasks

## 1. Fix the statements

- [ ] 1.1 Rewrite README step 5 of "How a change gets built" so completion requires a passing CLI record for every required check at the current clean HEAD and a reviewer who differs from the implementer, with no red condition, and remove `red-missing` from the README's list of live invariants; verify with `rg -n "recorded red|red failure|red-missing" README.md` showing no mandatory-red statement and no live `red-missing`, and by reading step 4 and step 5 together for agreement.
- [ ] 1.2 Fix rule 2 in `templates/factory/governance.md` to read "The IDE session the human opened is the only model budget."; verify with `rg -n "he IDE session" templates` returning nothing and `rg -n "The IDE session the human opened" templates/factory/governance.md` returning rule 2.

## 2. Conformance test for red

- [ ] 2.1 Add `test/red-statements.mjs` holding the shared phrase list and a `findRedRequired(text)` function, and make `test/red-not-required-text.test.mjs` import it; verify with `node --test test/red-not-required-text.test.mjs` passing unchanged in outcome.
- [ ] 2.2 Add `test/docs-agree-on-red.test.mjs` that checks governance rules 12 or 13 say red is optional, scans the README, the skill, command, charter, and rule templates, and the installed skill and rule copies, asserts rule 2 of the template, and asserts the old step 5 sentence is flagged and an "optional" sentence is not; verify with `node --test test/docs-agree-on-red.test.mjs` passing, and by temporarily restoring the old step 5 sentence in `README.md` and seeing the test fail naming `README.md` and the line.

## 3. Proposal outcome and cost

- [ ] 3.1 Add a second `proposal` rule to `openspec/config.yaml` that a proposal adding a gate, check, or lockout states the friction or outcome it serves and the cost it adds, under a `## Outcome and cost` section; verify with `npx openspec instructions proposal --change align-docs-with-optional-red --json` including the rule text.
- [ ] 3.2 Add `test/proposal-outcome.test.mjs` that requires the section in every active proposal whose `.openspec.yaml` `created` is on or after 2026-12-05 or unreadable, accepts either an outcome and cost or a no-gate statement, exempts earlier proposals, and asserts the rule text is in `config.yaml`; verify with `node --test test/proposal-outcome.test.mjs` passing, with a fixture proposal missing the section failing, and with the twelve existing open changes unaffected.

## 4. Freeze

- [ ] 4.1 Add a `## Gate freeze` section to `AGENTS.md` outside the managed block; verify with `node src/cli.mjs upgrade` (or the merge test in `test/`) leaving the section byte-identical, and `git diff AGENTS.md` showing no change inside the markers.

## 5. Integration

- [ ] 5.1 Run `npm test` and `npx openspec validate align-docs-with-optional-red --strict`; verify both exit zero.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
