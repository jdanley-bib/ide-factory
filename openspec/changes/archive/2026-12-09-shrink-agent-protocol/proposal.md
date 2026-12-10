# Proposal

## Why

Agents spend too much context and fail too often hand-assembling CLI evidence JSON and wading through duplicated stop rules. At least four archived changes (`evidence-file-for-attempt-transitions`, `reject-unknown-transition-evidence`, `prefer-json-file-inputs`, `classify-evidence-input-recovery`) exist solely to recover from agents feeding `idefactory attempt transition` bad input. Meanwhile, `README.md` has grown to ~65 KB (`## Gates and stops` alone is ~37 KB), `src/lib/command-help.mjs` is ~1,787 lines, and ~3 KB of `## Blocked states and authority` stop rules are duplicated verbatim across 10 templates and 35+ installed adapter files.

An agent should state intent (for example, "ready for verification" or "accept") and let the CLI collect `baseRev`, `changedFiles`, and check records from the repository state. Stop rules should be generated once into a single reference file that every skill links to, and a test should enforce size budgets so skills and agent-read README sections cannot silently bloat again.

## What Changes

- **Intent commands for attempt lifecycle**: Add zero-JSON intent subcommands under `idefactory attempt` (`begin`, `ready`, `handoff`, `accept`, `reject`) that gather repository evidence (`baseRev`, `changedFiles` excluding factory run-state, and stored CLI check records) from git and `.factory/`, route through the same transition validator and audit storage as `attempt transition`, and let an implementer move an attempt to `verifying` (or hand off to review/security-checking) in one command without writing JSON.
- **Work packets and help prefer intent commands**: Update work packets, orchestration hints, and `idefactory help` to name the intent commands as the primary path while retaining `idefactory attempt transition` (`--evidence-file` / `--evidence`) and `attempt preflight` for audit, multi-finding payloads, and backward compatibility.
- **Single generated stop-rules reference**: Change `scripts/build-guidance.mjs` to generate one canonical reference file (`templates/factory/stop-rules.md`, installed and upgraded as factory-owned `.factory/stop-rules.md`) from `src/lib/authority.mjs` and `src/lib/blocked-states.mjs`, and replace the repeated ~3 KB `## Blocked states and authority` block in every skill and rule with a compact generated pointer to `.factory/stop-rules.md`.
- **Skill and README size budgets**: Define explicit byte budgets for every shipped skill file under `templates/skills/*/SKILL.md` and for the agent-relevant sections of `README.md`, enforced by a guidance test that fails with the file or section name, current size, and budget when exceeded. Trim duplicated stop-rule and evidence-file prose in skills and `README.md` to meet the budgets.

## Out of Scope

- Removing `idefactory attempt transition`, `--evidence-file`, `--evidence`, `attempt preflight`, or the strict evidence schema — keep them intact for audit trails, structured `findings` payloads, and existing callers.
- Changing any governance gate, authority level, retry cap, clean-HEAD binding rule, or independent-review requirement.
- Rewriting `README.md` sections aimed solely at human onboarding/CI setup beyond trimming duplicated stop-rule prose in budgeted agent-read sections.
- Replacing `src/lib/command-help.mjs` with a different help architecture (only adding intent-command entries and updating examples/hints).

## Outcome and cost

- **Observed friction / outcome**: Agents repeatedly failed on hand-built transition JSON (prompting four separate recovery changes), and skill/README bloat grew unchecked (several skills exceed 11–15 KB and `README.md` exceeds 64 KB) because no automated check flagged size regressions. The new size-budget check in the guidance test suite keeps every skill and agent-read README section within a bounded token footprint.
- **Cost added**: One fast, read-only test (`test/guidance-budget.test.mjs`) in `npm test` (milliseconds, no subprocesses or git writes). Contributors who legitimately expand a skill or budgeted README section must either trim redundant prose or update the budget table in the same PR with justification. No new runtime CLI gate, approval, or lockout is added.

## Capabilities

### New Capabilities

_(None — all changes extend or refine existing capabilities.)_

### Modified Capabilities

- `guided-build`: Add intent commands (`attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, `attempt reject`) that delegate to the existing transition validator without requiring hand-built JSON, and update packets to present intent commands first while keeping `attempt transition` intact.
- `verification-evidence`: Define deterministic repo-state evidence collection (`baseRev` and `changedFiles` excluding factory run-state paths) used by intent commands, preserving existing check validity and clean-worktree rules.
- `cli-help`: Document the new `attempt` intent subcommands in `idefactory help attempt`, targeted help, and `--json` help, and update generated hints to steer agents toward intent commands first.
- `ide-adapters`: Generate one canonical stop-rules reference (`templates/factory/stop-rules.md` → `.factory/stop-rules.md`), replace duplicated `## Blocked states and authority` blocks in skills and rules with a compact generated pointer, and enforce per-skill and agent-read README section size budgets in the guidance test.

## Impact

- **CLI & core library**: `src/lib/attempt.mjs`, new `src/lib/attempt-intent.mjs` (or helper inside `src/lib/attempt.mjs`), `src/lib/verification-evidence.mjs` (git diff/changed-files helper), `src/lib/run.mjs`, `src/lib/writer-lease.mjs`, `src/lib/queue.mjs`, `src/lib/blocked-states.mjs`, `src/lib/command-help.mjs`.
- **Guidance generation & adapters**: `scripts/build-guidance.mjs`, `src/lib/adapters.mjs` (install/upgrade `.factory/stop-rules.md`), `templates/factory/stop-rules.md`, `templates/skills/*/SKILL.md`, `templates/cursor/rules/factory.mdc`, `templates/cline/rules/factory.md`, `templates/copilot/factory.agent.md`, installed adapter copies in this repo, and `README.md`.
- **Tests**: New tests for intent commands and size budgets (`test/attempt-intent.test.mjs`, `test/guidance-budget.test.mjs`), and updates to `test/guidance-block.test.mjs`, `test/guidance-wording.test.mjs`, `test/evidence-recovery-guidance.test.mjs`, `test/command-help.test.mjs`, and `test/generated-json-commands.test.mjs`.
