# Tasks

## 1. Repo-state evidence collection and intent commands

- [x] 1.1 Add `collectRepoEvidence(project, attempt)` in `src/lib/verification-evidence.mjs` to derive `baseRev` (from `attempt.startRevision` or git HEAD) and sorted, unique `changedFiles` excluding factory run-state paths (degrading to `null` / `[]` outside git), and verify with unit tests in `test/attempt-intent.test.mjs` covering committed changes, run-state exclusion, and non-git directories (`node --test test/attempt-intent.test.mjs`).
- [x] 1.2 Add `src/lib/attempt-intent.mjs` implementing one-transition-per-command `begin`, `ready`, `handoff`, `accept`, and `reject` intent transitions that gather repo state, refuse invalid source states (including refusing `ready` from `verifying` with a clear error naming `attempt handoff`), and delegate to `transitionAttempt` (preserving all existing identity, security-stage, clean-HEAD, rejection-cap, and lockout rules), and verify with tests in `test/attempt-intent.test.mjs` covering each intent path and refusal case (`node --test test/attempt-intent.test.mjs`).
- [x] 1.3 Wire `attempt begin|ready|handoff|accept|reject` into `src/lib/run.mjs`, register them as mutating commands in `src/lib/writer-lease.mjs` and `BLOCKED_COMMANDS` in `src/lib/run.mjs`, and verify CLI invocation, exit codes, and `--json` blocked-state reports in `test/attempt-intent.test.mjs` (`node --test test/attempt-intent.test.mjs`).

## 2. CLI help, work packets, and generated hints

- [x] 2.1 Add targeted, group (`idefactory help attempt`), and `--json` help entries for `attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, and `attempt reject` in `src/lib/command-help.mjs` while keeping global usage unchanged, and verify with `node --test test/command-help.test.mjs`.
- [x] 2.2 Update work packet rendering (`src/lib/queue.mjs`) and blocked-state recovery hints (`src/lib/blocked-states.mjs`) to prefer the zero-JSON intent commands for routine transitions while keeping `--evidence-file` for direct `attempt transition` calls and never emitting inline JSON, and verify with `node --test test/generated-json-commands.test.mjs test/packet-scenarios.test.mjs test/blocked-states.test.mjs`.

## 3. Single generated stop-rules reference

- [x] 3.1 Update `scripts/build-guidance.mjs` to generate `templates/factory/stop-rules.md` with the full rendered `## Blocked states and authority` reference and to write a compact pointer section linking to `.factory/stop-rules.md` into every `GUIDANCE_TARGETS` template; run `node scripts/build-guidance.mjs` and verify `node scripts/build-guidance.mjs --check` exits 0.
- [x] 3.2 Register `STOP_RULES_PATH = '.factory/stop-rules.md'` in `src/lib/adapters.mjs` alongside `GOVERNANCE_PATH` so `idefactory init` and `idefactory upgrade` install, digest-track, and preserve edited copies of `.factory/stop-rules.md`, and verify with `node --test test/install.test.mjs test/adapter-ownership.test.mjs`.
- [x] 3.3 Update `test/guidance-block.test.mjs`, `test/guidance-wording.test.mjs`, and `test/evidence-recovery-guidance.test.mjs` to assert the full generated stop rules in `templates/factory/stop-rules.md` / `.factory/stop-rules.md` and the compact pointer in all skill and rule templates/copies, then run `node --test test/guidance-block.test.mjs test/guidance-wording.test.mjs test/evidence-recovery-guidance.test.mjs`.

## 4. Skill and README trimming with enforced size budgets

- [x] 4.1 Update `templates/skills/*/SKILL.md`, rule templates, and installed adapter copies in this repository to use the zero-JSON intent commands as primary and remove duplicated stop-rule and evidence-file prose, then verify adapter sync and wording tests pass (`node --test test/guidance-block.test.mjs test/routine-steps-guidance.test.mjs test/guidance-human-allowlist.test.mjs`).
- [x] 4.2 Trim duplicated stop-rule tables and redundant command prose in the budgeted `README.md` sections (`## How a change gets built`, `## Gates and stops`, `## Commands`) by linking to `.factory/stop-rules.md` and `idefactory help <command>`, and verify existing README assertions pass (`node --test test/readme-adapters.test.mjs test/readme-approve-example.test.mjs test/docs-agree-on-red.test.mjs test/guidance-wording.test.mjs test/evidence-recovery-guidance.test.mjs`).
- [x] 4.3 Add `test/guidance-budget.test.mjs` enforcing UTF-8 byte budgets for every `templates/skills/*/SKILL.md` file and the three agent-read `README.md` sections (failing with the offending file or section name, actual size, and budget when exceeded), including unit tests for over-budget failure reporting, and verify with `node --test test/guidance-budget.test.mjs`.

## 5. End-to-end verification

- [x] 5.1 Run the full repository test suite (`npm test`) and `node scripts/build-guidance.mjs --check` and verify all tests and checks pass with zero regressions.
