# Proposal

## Why

Issue #67 reports that factory bookkeeping dominates a consumer repo's history, and that the review's cause (issue #38) no longer explains it. This repository's own history does not reproduce the trader figures, and it shows the pattern ended after #38. Before any fix is chosen, the cause needs to be measured and written down.

## What Changes

- Measure which factory steps lead agents to commit run state, from git history and the tracked factory records in the trader repository. Record the measured cause and its share in `design.md` before a fix is chosen.
- Require that a run on one work item leaves at most one commit whose changed paths are all under `.factory/`, or none.
- Require that two required checks recorded at one source revision are both accepted with no commit between them, and that `complete` still refuses a missing check.
- Require that any change moving stored attempt or evidence records keeps every tracked record and prints the plan before any file moves.
- Implement only the fix that the measurement supports. The options are listed in `design.md`; this proposal does not pick one.

## Capabilities

### New Capabilities

None. If the measured fix needs a storage capability of its own, the change adds its spec before implementation.

### Modified Capabilities

- `verification-evidence`: adds a requirement that recording evidence at one revision does not need a commit per step, and that `complete` still fails closed on a missing check.
- `shared-team-state`: adds requirements that a run leaves at most one state-only commit, and that moving stored records keeps every tracked record and shows the plan first.

## Impact

- Code: `src/lib/verification-evidence.mjs` (the run-state exemption at lines 572 to 589), the attempt and finalization code that writes `.factory/attempts` and `.factory/work`, and the approval and handoff commit paths. Which of these changes depends on the measured cause.
- Guidance: `templates/skills/` and the generated adapters, only if the chosen fix is guidance.
- Data: tracked run state under `.factory/attempts`, `.factory/work`, and `.factory/orchestration` in this repository (87, 86, and 56 files), which the fix must not lose.

## Outcome and cost

Outcome: the next change to the commit behavior starts from a measured cause instead of the #38 explanation, and a run stops adding a commit per step if the measurement confirms that pattern.

Cost: a read of a sample of consumer history for the measurement, and one throwaway project run after the fix as its acceptance check, one design section that must be filled before any code changes, and three new requirements that the tests must cover. This proposal adds no gate, check, or lockout. A fix chosen later that adds one must state its own friction and cost.
