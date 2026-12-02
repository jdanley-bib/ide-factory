# Proposal

## Why

The factory measures itself after `factory-insights`, but nothing reads the numbers or acts on them. Friction that repeats, such as the same stop on task after task, a human asked when an agent option existed, or a stop that left no event, stays in each project's records and never reaches the people who can fix the factory. The ide-factory repository is public and its users are a small group working on their own and company projects. Reports can reach the maintainers only if they carry nothing a project would not want public, and only if no one has to remember to write them.

## What Changes

- Add `idefactory reflect run|list|preview|decline`. `reflect run` applies a fixed set of detectors to the insights and the autonomy report and writes one finding per pattern to `.factory/reflections/<fingerprint>.json`. Findings are recomputed from records each time, counts never decrease, and a finding becomes `warranted` only when its evidence bar is met.
- The detectors cover factory mechanisms, not project speed: a stop code that recurs on distinct tasks, a redundant human intervention, a stop with no recorded event, repeated `--new-run`, attempts that need several verification runs, finalize failures, and a failure that carries no blocked-state code and recurs for the same command (`unclassified-failure`).
- Add `idefactory reflect submit`. It files one GitHub issue per warranted finding on the ide-factory repository, or comments on the issue that already exists, and only when project consent allows. The body is built from a fixed template and a closed vocabulary: detector, invariant code or command name, counts, rates, day-level dates, factory version, and tool labels. It names no project, change, task, path, URL, person, or free text. `reflect preview` prints the exact body.
- Add the consent setting `reflection.share` (`on`, `off`, `undecided`) in `.factory/config.json`. A new install defaults to `on`, including a non-interactive one, and says so with a sample. An existing project is `undecided`, stays local, and is asked once on `upgrade`. `IDEFACTORY_REFLECTION_SHARE=0` turns sharing off on a machine.
- Add `idefactory reflect share on|off|status`.
- Add a consent action `share-report` that `idefactory authorize` answers from the setting, with the single allowed target `github:jdanley-bib/ide-factory`.
- Queue findings in cloud runs. A cloud run runs `reflect run` and commits the findings. A local session where `gh` is signed in runs `reflect submit`. A cloud run never runs `reflect submit`.
- Deduplicate by a fingerprint marker in the issue body, cap new issues per submit, and allow at most one comment per finding per seven days.
- **BREAKING**: none.

## Capabilities

### New Capabilities

- `self-reflection`: detectors, findings, the evidence bar, the local store, preview, and decline.
- `reflection-sharing`: the consent setting and its install and upgrade behavior, the kill switch, the body vocabulary, submission, deduplication, rate limits, credentials, and the cloud queue.

### Modified Capabilities

- `risk-gates`: the action table gains a second table of consent actions, and `authorize` answers `share-report` from project consent.
- `ide-adapters`: installed guidance says when to run `reflect run`, that a cloud run never submits, and that the agent does not turn sharing on.
- `factory-event-log`: reflection events carry codes and counts only.

## Impact

- New `src/lib/reflection.mjs` (detectors, fingerprint, store, body template and validator) and `src/lib/issue-port.mjs` (the GitHub issue port using `gh`). Changes in `src/lib/run.mjs`, `src/lib/command-help.mjs`, `src/lib/install.mjs` (consent at init and upgrade), `src/lib/approval-actions.mjs` and `src/lib/authorize.mjs` (consent table), `src/lib/event-log.mjs` (allowlist), and `src/lib/govern.mjs` (doctor note for `undecided`).
- New `.factory/reflections/` directory in installed projects, created on the first `reflect run`.
- New tests under `test/`, including a fake `gh` selected through `IDEFACTORY_GH`.
- `README.md` and the shipped skills describe reflection and the consent rules; adapter copies and the adapter history are regenerated.
- Depends on `factory-insights` for the metrics. The consent action touches the `risk-gates` requirements for the action table and the authorization check.
- No new dependencies. `gh` is used only when the invoking user already has it.

Out of scope:

- Free text of any kind in a filed issue, including text written by the session model.
- Filing from a cloud run, or any token with write access to the ide-factory repository on a consumer's environment.
- Sharing to a repository other than the ide-factory repository.
- Reflecting on project speed, test quality, or model quality.
- Fixing a finding. The report goes to the maintainers, who decide.
