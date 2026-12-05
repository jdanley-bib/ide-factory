# Design

## Context

See `proposal.md` for the motivation. The survey of `README.md`, `docs/`, `templates/`, and `AGENTS.md` for statements of mandatory red found one stale sentence (README step 5) and one stale name (`red-missing` in the README's list of invariants). The skills, charters, rules, and command templates already say red is optional, and `test/red-not-required-text.test.mjs` and `test/guidance-wording.test.mjs` keep them there. Neither covers the README.

- `openspec/config.yaml` `rules` are read only by `openspec instructions`, where they are appended to an artifact's authoring prompt. In 1.14.3, `core/artifact-graph/instruction-loader.js` loads them and `core/validation/validator.js` never does. So `openspec validate` cannot fail on a proposal because of a rule.
- `idefactory init` writes `openspec/config.yaml` only when it is missing, and `.factory/governance.md` only when it is missing. Both are project-owned after install.
- `AGENTS.md` carries a managed block between `<!-- idefactory:start -->` and `<!-- idefactory:end -->`, rewritten from `templates/fragments/instructions.md` by `upgrade`. Text outside the markers is preserved by `mergeMarked`.

## Goals / Non-Goals

**Goals:**
- One answer on red in every statement the factory ships or the README makes, kept that way by a test.
- A way to make a gate-adding proposal state its outcome and cost that an agent actually sees at authoring time and a test can check.
- Record the freeze where agents read it first.

**Non-Goals:**
- Changing any gate, check, lockout, command, or blocked-state code.
- A general prose linter. The detector looks for named phrases.
- A new OpenSpec schema or a fork of `openspec validate`.

## Decisions

### The red test compares with governance and scans a named file set

`test/docs-agree-on-red.test.mjs` reads `templates/factory/governance.md`. It proceeds only when rule 12 or 13 contains "Red is optional evidence", so the test states the premise rather than assuming it. If governance ever says red is required, the test fails on the premise and the author must update the test and the docs together. It then scans these files with a shared phrase list and reports every hit with file and line:

- `README.md`
- `templates/skills/*/SKILL.md`, `templates/commands/**`, the charters under `templates/factory/agents/`, `templates/factory/governance.md`, and the three rule templates (`templates/cursor`, `templates/cline`, `templates/copilot`)
- `.cursor/rules/factory.mdc` and the other installed copies named by `SKILL_DIRS`, so a copy that was not regenerated is caught

The phrase list is the four patterns in `red-not-required-text.test.mjs` plus `recorded red failure`, `recorded red`, `test checks have a recorded red`, and a sentence-local pattern: "requires"/"required"/"fails closed unless"/"must" followed within the same sentence by "red" or "failing test", unless the sentence also contains "no", "not", "never", "nothing", "optional", or "without". The sentence-local pattern is the only heuristic. It is checked against the README at implementation time; any sentence it flags that is not a mandatory-red statement is handled by narrowing the pattern, not by an allowlist. The old step 5 sentence is a fixture in the test, so a detector that stops matching fails the test.

The phrase list is exported from a small `test/red-statements.mjs` helper and imported by `red-not-required-text.test.mjs`, so the two tests share one list.

**Alternative:** extend `red-not-required-text.test.mjs` to read the README. Rejected because that test's job is the shipped templates and packets, and the issue asks for a conformance test against governance. A shared list gives one source without merging the two jobs.

### The proposal rule is an instruction, and a test makes it checkable

`openspec validate` does not read `rules`, so the acceptance criterion "validate flags a gate-adding proposal with no outcome or cost" cannot be met by `config.yaml` alone. This change does two things.

1. The rule goes in `config.yaml` under `proposal`, so `openspec instructions proposal` tells the authoring session to write a `## Outcome and cost` section.
2. `test/proposal-outcome.test.mjs` fails for an active proposal that lacks the section. Detecting "adds a gate" from prose is unreliable, so the test does not try. Every active proposal created on or after the cutoff has the section, and the section either gives an outcome and a cost or says in one line that the change adds no gate, check, or lockout. The cutoff is the `created` date in `.openspec.yaml`, 2026-12-05, so existing changes are exempt and need no edit.

The cost is one short section on every new proposal. The alternative, a keyword detector for "gate", "check", "lockout", fails on proposals that use the words innocently and passes ones that avoid them, which is worse than a flat rule.

**Alternative:** accept the config rule alone and reword the acceptance criterion to "the authoring instructions include the rule". That is cheaper and adds no test, but nothing would fail when an author skips the section. Left to the maintainer; see the open question in the pull request.

The test uses the same section heading the rule names, and its own failure message quotes the rule text from `config.yaml`, so the two cannot disagree on the heading. A test case asserts the rule text is present in `config.yaml`.

### The freeze goes outside the managed block

The gate freeze is a decision about developing this repository, not guidance for every project that installs the factory. Putting it in `templates/fragments/instructions.md` would ship it to consumers and be rewritten by every `upgrade`. This repository's `AGENTS.md` gets a `## Gate freeze` section above the managed block. `mergeMarked` leaves it alone.

**Alternative:** add it to the template so consumers inherit the discipline. Rejected for now; a consumer project decides its own gates.

### README and governance edits

Step 5 becomes: "Finalize an accepted attempt with `idefactory complete <change> <id> --attempt <attemptId>`. Completion fails closed unless every required check has a passing CLI record bound to the current clean HEAD and the reviewer id differs from the implementer." The rest of the step, including the journal sentence, is unchanged. In the invariant list, `red-missing` is removed from the live codes, and the sentence that lists codes gains no new text. The blocked-state table keeps the retired row because stored records still read it.

The rule 2 fix is one letter. The existing installs are not touched: `writeIfMissing` never rewrites `.factory/governance.md`.

## Risks / Trade-offs

- The sentence-local phrase heuristic can produce a false positive on future README text. It fails loudly with file and line, so the author rewrites the sentence or narrows the pattern.
- The `created` cutoff depends on `.openspec.yaml` being present and well formed. The test treats a missing or unparsable date as "after the cutoff" so a proposal cannot dodge the section by omitting it.
- The proposal-outcome test adds a small recurring cost to every proposal, which is the point of the freeze, but it is itself a check. This proposal carries the statement it asks for.
- If `disclose-effective-requirements`, `red-method-selection`, or another open change edits the README step 5 paragraph first, this change rebases over it; the conflict would be small.
