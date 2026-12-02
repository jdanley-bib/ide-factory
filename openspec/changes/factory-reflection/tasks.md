# Tasks

## 1. Detectors and findings

- [ ] 1.1 Add `src/lib/reflection.mjs` with the detector table (id, function over insights and autonomy, bar, fixed title and text) for the seven detectors and the fingerprint function; verify with `test/reflection-detectors.test.mjs` for each detector firing at its bar, staying `observing` below it, and two projects producing the same fingerprint.
- [ ] 1.2 Make the `unclassified-failure` detector read the per-command unclassified counts from insights, with a bar of five occurrences on three distinct UTC days and the command key as the fingerprint discriminator; verify with tests for four failures on three days (`observing`), five on two days (`observing`), five on three days (`warranted`), two commands giving two findings, and the same pattern in two projects giving one fingerprint.
- [ ] 1.3 Add the findings store under `.factory/reflections/` with recompute, never-decrease counts, `declined` stickiness, and no change, task, or attempt ids; verify with tests that two runs over the same records give identical files, that pruned records do not lower a count, and that a secret-like note and a change name appear in no file.
- [ ] 1.4 Add `idefactory reflect run|list|preview|decline` with `--json`, read-only `list` and `preview`, and no `.factory/reflections/` created by init; verify with tests for each command, a directory-digest test for `list` and `preview`, and the init-does-not-create-it case.
- [ ] 1.5 Append `reflection.warranted` events and extend the event allowlist with `fingerprint`, `detector`, and `issue` only; verify with `test/event-log.test.mjs` passing and a new test that the event carries no text.
- [ ] 1.6 Add help entries for the `reflect` commands without changing the global usage text; verify with `node --test test/command-help.test.mjs`.

## 2. Consent

- [ ] 2.1 Add the `reflection.share` setting, the effective-state function with the `IDEFACTORY_REFLECTION_SHARE=0` kill switch, and `reflect share on|off|status`; verify with tests for each value, the kill switch, absent meaning `undecided`, and that `share off` makes no network call.
- [ ] 2.2 Write `on` at init for a new project (interactive prompt defaulting to yes, `--share-reflections`, `--no-share-reflections`), print the notice with the sample body, and leave an existing `config.json` byte-for-byte unchanged; verify with install tests for the non-interactive default, the opt-out flag, and the unchanged existing file.
- [ ] 2.3 Make upgrade leave an absent setting alone, print the notice, ask once when interactive and record the answer, and not ask again once `on` or `off` is recorded; verify with tests for non-interactive upgrade, an interactive `no` answer, and no second prompt.
- [ ] 2.4 Make `doctor` warn on an undecided state without failing; verify with `test/doctor-foundations.test.mjs` for the warning and a zero exit.
- [ ] 2.5 Add the consent-actions table and answer `authorize --action share-report --target <target>` from the effective state, with the new reasons, `--change` and `--task` rejected, and `approve share-report` rejected without writing; verify with `test/authorize.test.mjs` cases for authorized, `sharing-off`, `sharing-undecided`, `target-not-allowed`, the rejected flags, and no file under `.factory/approvals/`.

## 3. Submission

- [ ] 3.1 Add the body template and the closed-vocabulary validator, with `body-invalid` on any field outside its set or format and command names limited to registered command keys; verify with tests for a valid body and for a path, URL, email, change name, and free-text string each being refused, including one placed by editing a finding file.
- [ ] 3.2 Add `src/lib/issue-port.mjs` using `gh` through `IDEFACTORY_GH`, with a fake `gh` in `test/helpers`, search by the fingerprint marker across open and closed issues, create, and comment; verify with port tests against the fake for create, find, and comment.
- [ ] 3.3 Add `idefactory reflect submit`: check `authorize` first, validate, deduplicate by marker, comment at most once per seven days, create at most three issues, record the issue number, and report `credentials-unavailable` when `gh` is missing or signed out; verify with tests for sharing off, undecided, an existing issue, a recent comment, a closed issue, five warranted findings producing three issues, and no credentials leaving findings unchanged.
- [ ] 3.4 Add `reflect submit --dry-run` that prints planned actions and calls nothing; verify with a test that the fake `gh` records zero calls and the findings are unchanged.
- [ ] 3.5 Append `reflection.submitted` events with the issue number and issue-or-comment kind only; verify with a test that the event has no body or text field.

## 4. Guidance

- [ ] 4.1 Add the reflection guidance block to the `factory-run`, `factory-cloud`, `factory-governance`, and `factory-coordinator` skills in `templates/skills`, copy to the adapter paths in use, and regenerate with `node scripts/build-adapter-history.mjs`; verify with a drift test that fails when any copy differs, and with `node --test test/adapter-history.test.mjs test/adapter-ownership.test.mjs test/adapters-render.test.mjs test/help-guidance.test.mjs`.
- [ ] 4.2 Update `test/guidance-human-allowlist.test.mjs` so the new "does not run `reflect share on`" wording is allowed only against the `record-approval`-style human gate it is documented under, and update the README with reflection, consent, and the cloud queue; verify with `node --test test/guidance-human-allowlist.test.mjs test/readme-adapters.test.mjs`.

## 5. Integration

- [ ] 5.1 Add an end-to-end test over a fixture project: records produce a warranted finding, `preview` prints a valid body, `submit` with the fake `gh` creates one issue, a second `submit` comments or does nothing within seven days, and with sharing off nothing is called; verify the test passes.
- [ ] 5.2 Add a leak test that places a secret-like string in a review note, an approval note, an exception reason, a check log, a change name, and an environment value, then runs `reflect run`, `preview`, and `submit --dry-run` and asserts none of them appears in any output or finding file; verify the test passes.
- [ ] 5.3 Run `npm test` and `npx openspec validate factory-reflection --strict`; verify both exit zero.

## Workflow follow-up

- Run `idefactory reflect run` and `reflect preview` against this repository's own records and read each finding and body by eye before turning on `reflect submit` anywhere. This needs a human to judge, so it is not a factory work item.
- Tune the detector bars after the first real findings.
- Archive the change after the project's review requirements are satisfied and after `factory-insights` has landed.
