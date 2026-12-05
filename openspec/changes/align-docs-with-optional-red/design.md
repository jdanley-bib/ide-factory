# Design

## Context

See `proposal.md` for the motivation. The survey of `README.md`, `docs/`, `templates/`, and `AGENTS.md` for statements of mandatory red found one stale sentence (README step 5) and one stale name (`red-missing` in the README's list of invariants). The skills, charters, rules, and command templates already say red is optional, and `test/red-not-required-text.test.mjs` and `test/guidance-wording.test.mjs` keep them there. Neither covers the README.

How the files in question are written today:

- `.factory/governance.md` is in `STATE_FILES` in `src/lib/install.mjs` and is written with `writeIfMissing`. `upgrade` does not touch it. Doctor requires it to exist.
- `AGENTS.md`, `CLAUDE.md`, and `.github/copilot-instructions.md` carry a marked section rendered from `templates/fragments/instructions.md` by `renderAdapters` in `src/lib/adapters.mjs`. The adapter sync (`planAdapters`, `classify`, `markReplacements`, `stageConflicts`, `applyPlan`) writes it for each selected tool's instruction files.
- The same sync handles skills, commands, and rules. It records the digest of each rendering in `.factory/adapters.json`, and `templates/adapter-history.json` holds the digests of past renderings. An unmodified file is replaced, a missing file is created, and an edited file is left byte for byte unchanged, reported as `preserved`, and staged as an incoming copy with a diff. `--replace <path>` overwrites after a backup, `adapters pin` stops upgrades, and a preserved file makes the run exit 3. `--dry-run` previews. This is the behavior the `adapter-ownership` capability specifies.
- `openspec/config.yaml` `rules` are read only by `openspec instructions`, where they are appended to an artifact's authoring prompt. In 1.14.3, `core/artifact-graph/instruction-loader.js` loads them and `core/validation/validator.js` never does. So `openspec validate` cannot fail on a proposal because of a rule. `init` writes `openspec/config.yaml` only when it is missing.

## Goals / Non-Goals

**Goals:**
- One answer on red in every statement the factory ships or the README makes, kept that way by a test.
- A fix to the governance baseline reaches existing projects without overwriting a project's own text unseen.
- The gate freeze is installed by `init` and `upgrade`, not recorded by hand in one repository.
- A gate-adding proposal states its outcome and cost where an author sees it, and a test checks it.

**Non-Goals:**
- Changing any gate, check, lockout, command, or blocked-state behavior.
- A general prose linter. The detector looks for named phrases.
- A new confirmation prompt or a new replacement mechanism.
- A new OpenSpec schema or a fork of `openspec validate`.

## Decisions

### Governance is a generated file in the existing sync

`renderAdapters` gains one entry: path `.factory/governance.md`, kind `governance`, name `governance`, scope `file`, content the unmodified text of `templates/factory/governance.md`. It is rendered for every layout, including an empty tool selection, because governance is part of the factory core and not of any tool. `governance.md` leaves `STATE_FILES` so there is one writer, and `plannedState` for a dry-run `init` reports the file through the sync plan instead. Doctor keeps requiring the file.

Because the entry goes through the existing planner, the behavior the maintainer asked for is the behavior that already exists for every generated file:

| Local `.factory/governance.md` | Result |
|---|---|
| missing | created |
| equals the new rendering | current |
| equals the recorded baseline or a past rendering | replaced with the new rendering |
| has custom content, template changed since the recorded baseline or no baseline recorded | left unchanged, reported `preserved` with the incoming copy and a diff, exit 3 |
| has custom content, recorded baseline still equals the template | left unchanged, reported `modified`, exit 0 |
| pinned | left unchanged |

The warning is the report, the staged diff under the run directory, and the printed resolution commands, shown before anything is overwritten, because a preserved file is never written. Overwriting takes `idefactory upgrade --replace .factory/governance.md`, which backs the file up first. `--dry-run` shows the same plan with no writes.

**History.** An install made before this change has no manifest entry for governance, so the planner falls back to `templates/adapter-history.json`. `scripts/build-adapter-history.mjs` collects only instruction files and the adapter directories today. It gains `.factory/governance.md`, so the file's past renderings are in the table and an install that never edited it is recognized as unmodified and updated. An install that edited it is preserved. The table is regenerated, and the script only appends.

**Exit code.** A project with a customized governance file gets exit 3 from `upgrade` and `init` when the shipped template has changed since the file's recorded baseline, or when no baseline is recorded (an install from before this change). Until the owner pins the file, replaces it, or reconciles it, the exit stays 3. A customized file whose baseline still matches the template is left alone and reported `modified` with exit 0, so an unchanged template raises no alarm. That is the existing conflict code for the same situation on skills and rules. It is the one behavior change for existing projects, and the proposal states it as a cost.

**Alternative:** keep `writeIfMissing` and add a separate "governance refresh" with its own confirmation prompt. Rejected. It would duplicate the preserve, stage, backup, pin, and history logic that exists and is tested, and the CLI is driven by agents that cannot answer a prompt.

**Alternative:** also make the other `.factory/` files generated. Rejected. `team.md`, `decisions.md`, `config.json`, charters, and histories hold project state and decisions; governance is the one file that is factory policy.

### The gate freeze is part of the shared instruction section

The freeze is added to `templates/fragments/instructions.md`, which `renderAdapters` writes into each selected tool's instruction files (`AGENTS.md` for Grok Build, Copilot, and Cline; `.github/copilot-instructions.md` for Copilot; `CLAUDE.md` for Claude Code; all three for the legacy layout). The sync already protects text outside the markers, preserves an edited section, and updates an unmodified one, so no new sync code is needed. The text states what the freeze is, in the consumer's terms:

> Gate freeze: do not add a gate, check, or lockout without a statement, in the proposal that adds it, of the observed friction or outcome it serves and the cost it adds, under `## Outcome and cost`. Existing gates stay as they are.

Because the section text changes, `scripts/build-adapter-history.mjs` is rerun so projects that hold an earlier rendering of the section are updated and not treated as edited. This repository's own `AGENTS.md` and instruction files are brought current by running `node src/cli.mjs upgrade` and committing the result.

**Alternative:** put the freeze in this repository's `AGENTS.md` outside the markers. Rejected by the maintainer in favor of shipping it with `init` and `upgrade`.

### The red test compares with governance and scans a named file set

`test/docs-agree-on-red.test.mjs` reads `templates/factory/governance.md`. It proceeds only when rule 12 or 13 contains "Red is optional evidence", so the test states the premise rather than assuming it. If governance ever says red is required, the test fails on the premise and the author must update the test and the docs together. It then scans these files with a shared phrase list and reports every hit with file and line:

- `README.md`
- `templates/skills/*/SKILL.md`, `templates/commands/**`, the charters under `templates/factory/agents/`, `templates/factory/governance.md`, and the three rule templates (`templates/cursor`, `templates/cline`, `templates/copilot`)
- `.cursor/rules/factory.mdc` and the other installed copies named by `SKILL_DIRS`, so a copy that was not regenerated is caught

The phrase list is the four patterns in `red-not-required-text.test.mjs` plus `recorded red failure`, `recorded red`, `test checks have a recorded red`, and a sentence-local pattern: "requires"/"required"/"fails closed unless"/"must" followed within the same sentence by "red" or "failing test", unless the sentence also contains "no", "not", "never", "nothing", "optional", or "without". The sentence-local pattern is the only heuristic. It is checked against the README at implementation time; any sentence it flags that is not a mandatory-red statement is handled by narrowing the pattern, not by an allowlist. The old step 5 sentence is a fixture in the test, so a detector that stops matching fails the test.

The phrase list is exported from a small `test/red-statements.mjs` helper and imported by `red-not-required-text.test.mjs`, so the two tests share one list.

**Alternative:** extend `red-not-required-text.test.mjs` to read the README. Rejected because that test's job is the shipped templates and packets, and the issue asks for a conformance test against governance. A shared list gives one source without merging the two jobs.

### The proposal rule is an instruction, and a test makes it checkable

`openspec validate` does not read `rules`, so the acceptance criterion "validate flags a gate-adding proposal with no outcome or cost" cannot be met by `config.yaml` alone. This change does two things, as the maintainer directed.

1. The rule goes in `config.yaml` under `proposal`, so `openspec instructions proposal` tells the authoring session to write a `## Outcome and cost` section.
2. `test/proposal-outcome.test.mjs` fails for an active proposal that lacks the section. A proposal is active when its `tasks.md` still has an unchecked box, so a finished change such as `add-cloud-board-factory`, which has no `.openspec.yaml`, is not checked. Detecting "adds a gate" from prose is unreliable, so the test does not try. Every active proposal created on or after the cutoff has the section, and the section either gives an outcome and a cost or says in one line that the change adds no gate, check, or lockout. The cutoff is the `created` date in `.openspec.yaml`, 2026-12-05, so existing changes are exempt and need no edit.

The cost is one short section on every new proposal. A keyword detector for "gate", "check", "lockout" would fail on proposals that use the words innocently and pass ones that avoid them, which is worse than a flat rule.

The test uses the same section heading the rule names, its failure message quotes the rule text from `config.yaml`, and a test case asserts the rule text is present in `config.yaml`, so the two cannot disagree on the heading.

### README and governance edits

Step 5 becomes: "Finalize an accepted attempt with `idefactory complete <change> <id> --attempt <attemptId>`. Completion fails closed unless every required check has a passing CLI record bound to the current clean HEAD and the reviewer id differs from the implementer." The rest of the step, including the journal sentence, is unchanged. In the invariant list, `red-missing` is removed from the live codes. The blocked-state table keeps the retired row because stored records still read it. The README also gains one sentence where it describes `init` and `upgrade`, saying governance is now managed like the other generated files.

The rule 2 fix is one letter, and it now reaches existing installs through the sync.

## Risks / Trade-offs

- Existing projects with a customized `.factory/governance.md` see a preserved report and exit 3 on their next `upgrade`, because no baseline is recorded for it. They can pin the file, replace it, or edit it to match. Nothing is lost, and a CI that runs `upgrade` and treats exit 3 as failure has to be told once.
- The past-rendering table must contain the governance renderings that real installs hold. The history script runs each past commit's own `init`, which wrote `.factory/governance.md` in every commit, so the shipped renderings are all collected. A hand-edited rendering is correctly preserved.
- The sentence-local phrase heuristic can produce a false positive on future README text. It fails loudly with file and line, so the author rewrites the sentence or narrows the pattern.
- The `created` cutoff depends on `.openspec.yaml` being present and well formed. The test treats a missing or unparsable date as "after the cutoff" so a proposal cannot dodge the section by omitting it.
- The proposal-outcome test adds a small recurring cost to every proposal, which is the point of the freeze, but it is itself a check. This proposal carries the statement it asks for.
- Consumer projects get the freeze text but not the test or the config rule, because `openspec/config.yaml` is project-owned after `init`. The freeze there is guidance only.
- If another open change edits the README step 5 paragraph or `templates/adapter-history.json` first, this change rebases over it; the README conflict would be small and the history file is regenerated.
