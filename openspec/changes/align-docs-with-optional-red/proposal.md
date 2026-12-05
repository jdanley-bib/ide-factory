# Proposal

## Why

Part of #66, under the epic #65. `scenario-driven-build` made red optional: governance rules 12 and 13 say no transition, handoff, acceptance, or completion requires one, and the code agrees. The prose has not caught up in two places.

- README step 5 of "How a change gets built" still says completion fails closed unless "test checks have a recorded red failure". Step 4 of the same list says "A failing test is optional". An agent that reads the README gets both. The same README names `red-missing` as a live unmet invariant, but that code is retired in `src/lib/blocked-states.mjs` and no gate emits it.
- Governance rule 2 in `templates/factory/governance.md` reads "he IDE session the human opened", with a lost first letter. Every project installed from the template gets the typo.

Nothing keeps these from drifting again. `test/red-not-required-text.test.mjs` scans the packets and the shipped templates for four stale phrases, but not the README and not the sentence in step 5, and it does not compare any text with what governance says. A gate-adding proposal also has no stated reason to exist. The red gate was added and then removed after it cost more than it protected, and the next gate proposal should have to say what friction it serves and what it costs before it is accepted.

## What Changes

- README: rewrite step 5 so completion requires a passing CLI record for every required check bound to the current clean HEAD, a reviewer who differs from the implementer, and nothing about red. Remove `red-missing` from the list of live invariants, and say in one clause that it is retired where the list needs to mention it. Fix any other sentence that states a mandatory red; the survey found only these two.
- `templates/factory/governance.md`: fix the rule 2 typo to "The IDE session the human opened is the only model budget."
- New test `test/docs-agree-on-red.test.mjs`. It reads governance rules 12 and 13 and, while they say red is optional, fails when the README, a shipped skill, a charter, a command template, or a rule says red or a failing test is required. It reuses the phrase list of `red-not-required-text.test.mjs`, adds the README phrasing found above, and proves the detector by feeding it the old step 5 sentence. It also asserts that rule 2 of the template reads "The IDE session the human opened".
- `openspec/config.yaml`: a second `proposal` rule saying a proposal that adds a gate, a check, or a lockout states the observed friction or outcome it serves and the cost it adds.
- New test `test/proposal-outcome.test.mjs`: every active proposal created on or after 2026-12-05 (the `created` date in its `.openspec.yaml`) has a `## Outcome and cost` section that either states an outcome and a cost or states that it adds no gate, check, or lockout. Proposals created earlier are exempt, so the twelve open changes are untouched.
- `AGENTS.md`: a short "Gate freeze" section outside the managed `idefactory:start`/`idefactory:end` block, so `idefactory upgrade` keeps it. It says no new gate machinery without the outcome and cost statement.

## Outcome and cost

Outcome: an agent that reads the README, a skill, or a rule gets one answer on red, and a reviewer of a gate-adding proposal has the friction and the cost in front of them. The #65 epic exists because gates piled up faster than evidence that they helped.

Cost: two small tests that run in `npm test`, one extra section in each new proposal, and one rule an author has to follow. No gate, check, lockout, or command is added to the factory itself, and no existing gate is removed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `human-governance`: the governance baseline's rule 2 reads correctly; proposals that add gate machinery state an outcome and a cost, and the repository records the freeze.
- `guided-build`: shipped documentation agrees with governance that red is optional.

## Overlap with open changes

Checked against the twelve open changes listed in the issue. None edits the README step 5 sentence, rule 2, `openspec/config.yaml`, or the repository's `AGENTS.md`, so none conflicts on the files this change edits.

- `disclose-effective-requirements`, `red-method-selection`, `actionable-blocked-states`: modify `guided-build`. Their requirements are about packets, methods, and standing decisions. This change adds one separate `guided-build` requirement and modifies none of theirs. `disclose-effective-requirements` MODIFIES a requirement named "Packet states the red requirement", which is no longer in the main spec (the main spec has "Packet states the task class and required checks"). That is a stale delta in that change, not caused by this one.
- `align-approval-actions`, `add-cloud-board-factory`: modify `human-governance`. Requirements "Approval record", "Action lists agree", "Approve help lists every action", and "Doctor checks optional integrations" are untouched here. "Action lists agree" is already in the main spec, so that change appears partly applied but unarchived.
- `append-red-records`, `accepted-attempt-evidence-recovery`, `red-method-selection`: their tasks touch README and `governance.md` for red reuse, waive, invalidate, and method wording. They describe red as optional already. This change edits only README step 5, the `red-missing` mention, and rule 2, so the edits do not overlap line for line, but a rebase may be needed if any of those changes later edits the same README paragraph.
- The rest (`agent-judged-operation-retries`, `cover-routine-steps-on-request`, `measure-autonomy`, `preserve-check-argv`, `reconcile-changed-tasks`): no shared capability or file.
- Archived `scenario-driven-build` and `single-source-agent-guidance` are the base this builds on.

Out of scope:

- Removing, weakening, or changing any existing gate, check, or lockout. The new rule and the freeze apply to new proposals only.
- Rewriting, reordering, or splitting the README.
- Retiring or renaming the `red-missing` blocked-state code or any command.
- Refreshing existing installs. `.factory/governance.md` is written only when missing, so projects installed before this fix keep their copy; this repository's own `.factory/governance.md` already reads correctly and is left as is.
- Generating guidance from tables, which `single-source-agent-guidance` already does.
- Changing `openspec validate` itself or the pinned OpenSpec version.
