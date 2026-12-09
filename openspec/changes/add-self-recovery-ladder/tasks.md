## 1. Red tests for self-recovery ladder
- [ ] 1.1 Write failing tests in `test/self-recovery-ladder.test.mjs` covering: next untried rung on `loop-detected`, non-repetition of tried rungs, skipping rungs when actor lacks authority, `modelProfile` hint without automatic model selection, human stop with `rungsTried` when all eligible rungs are exhausted, and unchanged attempt evidence when recording a rung.
  - Verify: `node --import ./support/hermetic-test-env.mjs --test test/self-recovery-ladder.test.mjs` fails before implementation.

## 2. Ladder data and blocked-state selection
- [ ] 2.1 Add `SELF_RECOVERY_LADDER` data and rung filtering (by `rungsTried` and actor authority) to `src/lib/blocked-states.mjs`, including `modelProfile` hint on `stronger-model-profile` and `rungsTried` on the final human-level stop.
  - Verify: `node --import ./support/hermetic-test-env.mjs --test test/self-recovery-ladder.test.mjs test/blocked-states.test.mjs` passes.

## 3. Rung marker persistence and CLI command
- [ ] 3.1 Persist `recoveryRungsTried` per work item on the active run session in `src/lib/run-session.mjs` (schemaVersion 1 compatible) without mutating attempt evidence, and wire `idefactory attempt recover <attemptId> --rung <id>` in `src/lib/run.mjs`, `src/lib/writer-lease.mjs`, and `src/lib/command-help.mjs`.
  - Verify: `node --import ./support/hermetic-test-env.mjs --test test/self-recovery-ladder.test.mjs test/writer-lease.test.mjs test/cli-help.test.mjs` passes.

## 4. Full verification
- [ ] 4.1 Run full test suite, strict OpenSpec validation, upgrade dry-run, and secretlint.
  - Verify: `npm test`, `npx openspec validate add-self-recovery-ladder --strict`, `node src/cli.mjs upgrade --dry-run`, and `npm run secretlint` all pass with 0 errors.
