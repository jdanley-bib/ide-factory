# Design

## Context

`factory-insights` gives a pure `buildInsights(records)` and the autonomy report already classifies interventions as `policy-decision`, `failure`, or `redundant`. The event log is allowlisted field by field in `sanitizeEvent`, and every external effect is checked with `idefactory authorize`, which today answers from human-recorded approvals bound to a change, a target, and an expiry. `src/lib/forge.mjs` is the only code that talks to a forge, and it handles pull requests. No code files an issue.

Two facts shape everything below. The ide-factory repository is public, and some consumers run it on company projects. Cloud runs have a token scoped to the consumer's repository, not the ide-factory repository, and `gh` in a cloud VM is read-only. See proposal.md - Why.

## Goals / Non-Goals

**Goals:**
- Findings that are deterministic, auditable, and reproducible from records.
- A shared body that is safe by construction: a reader of the code can see that project data cannot reach it.
- Sharing on by default for new installs, with a one-line opt-out and a preview.

**Non-Goals:**
- Letting the session model write any text that is sent.
- Reflecting on anything but factory mechanisms.
- Any new write path into the ide-factory repository from a cloud run.

## Decisions

**1. Detectors are a table in `src/lib/reflection.mjs`.** Each row has an id, a function over `buildInsights` and the autonomy report, a bar (occurrences and distinct tasks), and a fixed issue title and explanation text. The seven rows are `recurring-stop`, `redundant-intervention`, `unrecorded-stop`, `new-run-churn`, `retry-heavy-attempts`, `finalize-failures`, and `unclassified-failure`. Each describes a mechanism the factory owns. Alternatives: generic speed or pass-rate detectors. Rejected because they mostly describe a project's tests or a model's quality, and would flood the maintainers with reports they cannot act on.

**1a. `unclassified-failure` reads `command.error` events.** A mutating command that fails with no blocked-state mapping appends `command.error` with code `unclassified` and the command key, and no task, so the detector counts occurrences per command key and distinct UTC days instead of distinct tasks. The initial bar is five occurrences on three days, a constant in the table. The fingerprint discriminator is the command key, which comes from the command registry and is not project data. It is the reflection-side counterpart of `classify-handoff-failures`: the factory has stops it cannot yet classify, and the maintainers need to know which command keeps producing them. Once a stop is classified the failures stop being `command.error` events and the finding stops growing. The counts come from `factory-insights`, which reports unclassified failures by command. Alternative: record the failure message with the event. Rejected because messages can hold paths and ids. Alternative: add the task to `command.error`. Rejected for this change, since it alters an event the autonomy report already reads.

**2. The body is a template, not prose.** Title, explanation, and recommended check all come from the detector row. Only validated fields are substituted. Alternative: let the session model write a narrative from the aggregate. Rejected: free text cannot be checked against an allowlist, and a public issue is the wrong place to learn that it leaked something. A later change may add a locally kept model note that is never sent.

**3. A closed-vocabulary validator runs before every send.** Detector ids come from the table, invariant codes from the blocked-state table, counts and rates are numbers, dates are `YYYY-MM-DD`, versions match a semver pattern, and tool labels come from the registry. Anything else makes `submit` refuse with `body-invalid`. Alternative: scrub the finished text for paths and URLs. Rejected because scrubbing misses what it was not told about and a vocabulary does not.

**4. Findings live in `.factory/reflections/<fingerprint>.json` and are committed.** That is how a finding made in a cloud run reaches a local session: it travels with the pull request. The file holds no change name, task id, or attempt id, so committing it adds nothing a private repository did not already hold in its own team memory. Counts are recomputed from records each run and clamped to never decrease, so pruned records cannot erase evidence. The fingerprint is `sha256(detector[:code])` truncated, so independent projects agree on it and the maintainers see one issue with growing counts.

**5. Consent is a setting, and `authorize` answers it through a second action table.** `share-report` is a consent action: authorized when the effective state is `on` and the target is `github:jdanley-bib/ide-factory`. It is not an approval. Approvals are per change, expire within 720 hours, and are written by a person, so using one would nag every month and bind to a change the report has no use for. Alternative: bypass `authorize` and check the setting inside `submit`. Rejected because the repository rule is that every external effect asks `authorize`, and one uniform answer is easier for an agent to follow than an exception. The approvable table, and the "action lists agree" consistency test, stay untouched.

**6. Tri-state setting with an environment kill switch.** `on`, `off`, and `undecided` (absent). New installs write `on` and print a notice with a sample body. Existing projects are `undecided` and local until someone answers once, because they never saw the notice, and the only moment to ask is an interactive upgrade. Non-interactive upgrade prints the notice and changes nothing. `IDEFACTORY_REFLECTION_SHARE=0` overrides to `off` for a machine where policy forbids sharing. Non-interactive new installs are `on` by the owner's decision; the notice, the preview, and the kill switch are the safeguards.

**7. `submit` runs only where a person is signed in to `gh`.** `src/lib/issue-port.mjs` shells out to `gh` (binary overridable with `IDEFACTORY_GH` for tests), never reads a token, and reports `credentials-unavailable` when there is no signed-in account. The issue is posted under that person's account, which the install notice says. Alternative: a relay service or a bot token. Rejected: it creates something to host and a secret to guard for a handful of users.

**8. Deduplication is a body marker plus a search.** Each body ends with `<!-- idefactory-reflection:<fingerprint> -->`. `submit` searches open and closed issues for it. A hit means a comment, at most once per seven days; a closed issue is commented on, not reopened. At most three new issues per `submit`. Alternative: a label per fingerprint. Rejected because labels need permissions to create.

**9. No hook inside `run`.** `reflect run` is explicit and idempotent, and installed guidance tells the agent to run it when a run stops. Alternative: run it automatically at every stop. Rejected because it would add a write to the control loop and a failure mode to `run`.

**10. One allowed target, hardcoded.** A fork would need to change the constant. Alternative: a configurable target. Rejected because a configurable target turns the consent into "send to anywhere".

## Risks / Trade-offs

- [`unclassified-failure` also counts mistakes by the caller, such as an unknown attempt id or a missing flag, because they are plain errors too] → The bar needs repeats across days for one command, the finding names only the command, and `reflect decline` silences one locally. If it is still noisy, the follow-up is a closed cause code on the event, not the message.

- [A field leaks project data into a public issue] → Closed vocabulary with a refuse-to-send validator, templated text, and a test that feeds secret-like strings through every record type and asserts none reaches `preview` output.
- [Default-on surprises a coworker whose project is company work] → Notice with a sample at init, `reflect preview`, `reflect share off`, the environment kill switch, and `undecided` for every existing project.
- [The issue is posted under a person's GitHub account] → Said in the notice; `submit` is explicit and local; a cloud run cannot do it.
- [Noise: reports that are really about a project, not the factory] → Detectors are limited to factory mechanisms, bars are per detector, one issue per fingerprint, and `reflect decline` silences one locally.
- [Thresholds are guesses] → They are constants in one table, to be tuned against real findings; the first backtest runs over this repository's own history.
- [A finding file is edited by hand to smuggle text] → The validator checks the file's fields, not only freshly computed ones.
- [`gh` search results lag a just-created issue] → A recorded issue number on the finding is checked first; the search is only for findings with none.

## Migration Plan

1. Ship with `reflection.share` absent for every existing project, so nothing is sent until someone answers.
2. New installs get `on` with the notice.
3. Rollback is `reflect share off` per project or `IDEFACTORY_REFLECTION_SHARE=0` per machine. Removing the commands leaves `.factory/reflections/` as inert JSON.

## Open Questions

- Should a local `run` offer to submit when it stops, or only the explicit command? The explicit command is enough to ship; offering can wait for real use.
- Should the issue use a `reflection` label when the repository has one? It does not change the specs, since the marker carries the identity.
- Are the detector bars right? They are constants and can be tuned after the first real reports.
