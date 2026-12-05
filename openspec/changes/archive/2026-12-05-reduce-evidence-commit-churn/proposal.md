# Proposal

## Why

Issue #67 reports that factory bookkeeping dominates a consumer repo's history, and that the review's cause (issue #38) no longer explains it. This repository's own history does not reproduce the trader figures, and it shows the pattern ended after #38. Before any fix is chosen, the cause needs to be measured and written down.

## What Changes

- Measure which factory steps lead agents to commit run state, from git history and the tracked factory records in the trader repository. Record the measured cause and its share in `design.md` before a fix is chosen. (Done: the cause is the agent committing records that no tool rule requires.)
- Add a run-state location. A new project in a git worktree keeps the records the tool writes during a run (attempts, the work queue, run sessions, observability, the ledger, the identity note, and blocked reports) in a store under the git common directory, outside the worktree. Approvals, decisions, exceptions, reconciliation decisions, methods, agent histories, and project configuration stay tracked.
- Require that a run on one work item changes no run-state path in the worktree, so no commit made during the run is made up only of run state.
- Require that two required checks recorded at one source revision are both accepted with no commit between them, and that `complete` still refuses a missing check.
- Add `idefactory upgrade --state local`, which prints the plan before it writes, keeps every record byte for byte, stages the removal of the moved paths without committing, and writes nothing on a dry run.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `verification-evidence`: adds a requirement that recording evidence at one revision does not need a commit per step, and that `complete` still fails closed on a missing check.
- `shared-team-state`: modifies "Machine work state" to add the run-state location, and adds requirements that run state the tool writes stays out of the source history, that human records stay in the worktree, and that moving run state keeps every record and shows the plan first.

## Impact

- Code: `src/lib/layout.mjs` (the resolver), every module that reads or writes a moved path (about 25 files under `src/lib`), `src/lib/install.mjs` and `src/lib/run.mjs` (init and upgrade), `src/lib/command-help.mjs`, and `support/hermetic-test-env.mjs`.
- Documentation: the README, `templates/factory/README.md`, `templates/factory/governance.md`, and the skills that name `.factory/attempts` or `.factory/work`, plus the regenerated factory copies in this repository.
- Data: tracked run state under `.factory/attempts`, `.factory/work`, and `.factory/orchestration` in this repository (87, 86, and 56 files), which `upgrade --state local` must keep.
- Behavior change for new projects: run state is no longer pushed with the branch. A second clone or a cloud run does not see it. The follow-up for that is a side ref (B2), not part of this change.

## Outcome and cost

Outcome: a run on one work item no longer adds any commit made of run state to the product branch, and a successful run needs no record kept in the repository afterwards. The record during the run stays on the machine that ran it.

Cost: a resolver and about 25 modules routed through it, one new `upgrade` flag, and the loss of cross-machine run state for projects on the local location. The change adds no gate, check, or lockout, and no step for the person running the factory. The one added action is the optional `upgrade --state local` for an existing project, followed by one commit.
