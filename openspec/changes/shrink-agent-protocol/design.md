# Design

## Context

See `proposal.md` for motivation and observed friction. Today:
- `src/lib/attempt.mjs` enforces the attempt state machine (`planned → assigned → implementing → [red-confirmed] → verifying → [security-checking] → awaiting-review → accepted | rejected → finalized`), with `checkTransition` and `transitionAttempt` validating all invariants.
- Agents must currently pass `--evidence-file <tmp>` (or inline `--evidence <json>`) to `idefactory attempt transition`, even when the CLI already has `attempt.startRevision`, git diff state (`src/lib/verification-evidence.mjs`), and stored CLI check records.
- `scripts/build-guidance.mjs` renders `## Blocked states and authority` (~3 KB) into 10 templates (3 rules + 7 skills), which `src/lib/adapters.mjs` copies into up to 5 IDE skill directories (35+ installed files).
- `src/lib/adapters.mjs` already manages factory-owned markdown files in `.factory/` (such as `GOVERNANCE_PATH = '.factory/governance.md'`) with digest-tracked `init` and `upgrade` preservation.

## Goals / Non-Goals

**Goals:**
- Let an implementer or reviewer complete every routine attempt transition with one plain-flag command and zero hand-authored JSON.
- Reuse 100% of existing transition validation (`checkTransition`, `transitionAttempt`), writer-lease locking, blocked-state reporting, and audit evidence storage.
- Render stop rules and human-gate tables into one canonical file (`templates/factory/stop-rules.md` → `.factory/stop-rules.md`) so table updates touch one generated file while all skills point to it.
- Enforce concrete UTF-8 byte budgets for every skill file and the agent-read `README.md` sections in `npm test`.

**Non-Goals:**
- Replacing or weakening `attempt transition`, `--evidence-file`, `--evidence`, `attempt preflight`, or the strict evidence schema.
- Adding new governance gates, changing authority levels, or altering `verify run` / `complete` invariants.
- Refactoring `src/lib/command-help.mjs` beyond adding intent-command entries and updating packet/option hints.

## Decisions

### 1. Intent subcommands under `idefactory attempt`
Add five intent subcommands under `idefactory attempt`, implemented in a thin adapter module (`src/lib/attempt-intent.mjs`) that constructs the strict evidence object and calls `transitionAttempt`:
- `idefactory attempt begin <attemptId> --by <implementerId>`: `assigned → implementing`, setting `implementerId` and `baseRev` (from `attempt.startRevision` or current HEAD).
- `idefactory attempt ready <attemptId> [--by <implementerId>]`: moves `implementing` or `red-confirmed` → `verifying` (and if currently `assigned` with `--by` or an already-stored `implementerId`, steps `assigned → implementing → verifying`), populating `baseRev` and `changedFiles` from repository state.
- `idefactory attempt handoff <attemptId>`: moves `verifying` → `security-checking` when `requiresSecurityStage(item)` is true, or `verifying` → `awaiting-review` otherwise, relying on stored CLI check records via `checkTransition`.
- `idefactory attempt accept <attemptId> --by <id> [--note <text>]`: from `security-checking`, moves to `awaiting-review` with `{ securityReviewerId: by, verdict: 'ACCEPT', notes }`; from `awaiting-review`, moves to `accepted` with `{ reviewerId: by, verdict: 'ACCEPT', notes }`.
- `idefactory attempt reject <attemptId> --by <id> --note <text>`: from `security-checking`, moves to `rejected` with `{ securityReviewerId: by, verdict: 'REJECT', notes }`; from `awaiting-review`, moves to `rejected` with `{ reviewerId: by, verdict: 'REJECT', notes }`. Structured `findings` remain supported via `attempt transition ... --evidence-file`.

**Why**: Keeping intent verbs under `idefactory attempt` matches existing subcommands (`start`, `abandon`, `reopen`, `repoint`, `show`), preserves the top-level CLI surface and global usage text, and makes every transition explicit without guessing whether an implementer wants to enter `verifying` or `awaiting-review`.
**Alternatives considered**:
- *Top-level verbs (`idefactory ready`, `idefactory accept`)*: clutters the top-level namespace and diverges from `attempt start` / `attempt abandon` / `attempt reopen`.
- *Single `attempt advance` command*: ambiguous between `verifying` and `awaiting-review` and harder for reviewers to express `accept` vs `reject`.

### 2. Repo-state evidence collection
Add a read-only helper `collectRepoEvidence(project, attempt)` in `src/lib/verification-evidence.mjs` (reusing `resolveGitBinding` and `isFactoryRunStatePath`):
- `baseRev`: `attempt.startRevision || resolveGitBinding(project).sourceRevision || null`.
- `changedFiles`: when in a git worktree and `baseRev` is present, union of `git diff --name-only <baseRev>..HEAD` (if `baseRev` is a valid commit) and uncommitted paths from `git status --porcelain -uall`, normalized to POSIX repo-relative paths, filtered to exclude `isFactoryRunStatePath(rel, project)`, deduplicated, and sorted. When not a git worktree (or git has no commits), returns `{ baseRev: null, changedFiles: [] }`.
- Check records are never fabricated: `attempt handoff` relies on the existing `missingCheckReasons` / `assertPassingCliSecurityEvidence` checks in `checkTransition`.

**Why**: The CLI already owns git state inspection and run-state path filtering in `verification-evidence.mjs`. Reusing those primitives ensures `changedFiles` agrees with clean-HEAD rules and never leaks `.factory/attempts/` noise into evidence.
**Alternatives considered**:
- *Requiring a clean worktree on `attempt ready`*: too strict when an implementer enters `verifying` before committing, whereas `verify run` and `attempt handoff` already enforce clean-HEAD binding for passing checks.

### 3. Single generated stop-rules reference (`.factory/stop-rules.md`)
- `scripts/build-guidance.mjs` generates `templates/factory/stop-rules.md` containing the full rendered `## Blocked states and authority` reference (human-gate table with commands, stop rules, retry classes, `invalid-evidence-input` recovery, authority levels, enforcement labels).
- `src/lib/adapters.mjs` adds `STOP_RULES_PATH = '.factory/stop-rules.md'` alongside `GOVERNANCE_PATH = '.factory/governance.md'` so `idefactory init` and `idefactory upgrade` install, track digests in `.factory/adapters.json`, and preserve user-edited copies identically to `governance.md`.
- In every target rule and skill template (`GUIDANCE_TARGETS`), `scripts/build-guidance.mjs` replaces the repeated ~3 KB block with a compact 3-line generated pointer under `## Blocked states and authority` directing the agent to `.factory/stop-rules.md` (with `idefactory help <command> --json` for command details).
- `node scripts/build-guidance.mjs --check` checks both `templates/factory/stop-rules.md` and the compact pointer in every target template.

**Why**: Moving the full table to `.factory/stop-rules.md` cuts ~3 KB × 10 templates (~30 KB of duplicated templates, >100 KB across installed skill dirs) down to one ~3 KB generated file. When a gate or stop rule changes, only `templates/factory/stop-rules.md` (and installed `.factory/stop-rules.md`) diffs.
**Alternatives considered**:
- *Keeping the full block inline in rules only and linking from skills*: still duplicates the block across 3 rule files (Cursor, Cline, Copilot) instead of one canonical generated file.
- *Putting stop rules only in `idefactory help run`*: agents frequently read markdown files directly without running help first; a checked-in `.factory/stop-rules.md` is zero-latency and versioned with adapters.

### 4. Skill and README size budgets
Add `test/guidance-budget.test.mjs` with explicit UTF-8 byte ceilings:
- **Per-skill budgets (`templates/skills/*/SKILL.md`)**:
  - Core orchestration / governance / build skills (`factory-run`, `factory-cloud`, `factory-governance`, `factory-coordinator`, `factory-build`): **8,500 bytes** max (down from 11.3–15.5 KB today).
  - Workflow / role skills (`factory-openspec`, `factory-review`, `factory-plan`, `factory-status`, `factory-triage`, `factory-full`, `factory-verify`): **5,500 bytes** max (down from up to 8.7 KB today).
  - Focused helper skills (`factory-intake`, `factory-product-draft`, `factory-scrap`, `factory-setup`, `factory-tdd`, `factory-debug`): **3,500 bytes** max.
- **Agent-read `README.md` section budgets**:
  - `## How a change gets built`: **3,500 bytes** max (currently ~3.0 KB).
  - `## Gates and stops`: **16,000 bytes** max (currently ~36.8 KB — trimmed by linking to `.factory/stop-rules.md` and `idefactory help <command>` instead of duplicating stop-rule tables and long flag catalogs).
  - `## Commands`: **5,000 bytes** max (currently ~4.2 KB).
- When any file or section exceeds its budget, the test fails with a message naming the file or section heading, actual bytes, and configured budget.

**Why**: Concrete byte ceilings prevent protocol creep from quietly re-inflating skills and README after this cleanup. Tiered budgets give orchestration skills enough room for required invariants without letting focused skills balloon.
**Alternatives considered**:
- *Single flat ceiling for all skills*: either too tight for `factory-run`/`factory-cloud` or too loose for `factory-debug`/`factory-tdd`.
- *Line-count only*: easily gamed by long single-line paragraphs; UTF-8 bytes correlate closely with prompt token count.

## Risks / Trade-offs

- **[Existing guidance tests assert inline stop-rule text in skills]** → Update `test/guidance-block.test.mjs`, `test/guidance-wording.test.mjs`, and `test/evidence-recovery-guidance.test.mjs` so full stop-rule assertions target `templates/factory/stop-rules.md` / `.factory/stop-rules.md` while skill tests assert the compact pointer.
- **[`README.md` trimming might accidentally remove a phrase asserted by another test]** → Run the full `npm test` suite after trimming `README.md` (`test/readme-adapters.test.mjs`, `test/readme-approve-example.test.mjs`, `test/docs-agree-on-red.test.mjs`, `test/evidence-recovery-guidance.test.mjs`, `test/guidance-wording.test.mjs`) and preserve every contractually required anchor or link it cleanly to `.factory/stop-rules.md`.
- **[Agents trained on older prompts still calling `attempt transition --evidence-file`]** → Keep `attempt transition` and `--evidence-file` / `--evidence` 100% intact and tested; intent commands are strictly additive.
- **[Writer-lease coverage for new `attempt` subcommands]** → Register `attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, and `attempt reject` as mutating commands in `src/lib/writer-lease.mjs` and `BLOCKED_COMMANDS` in `src/lib/run.mjs` so they acquire the writer lease and emit `--json` blocked-state reports identically to `attempt transition`.

## Migration Plan

1. Implement intent subcommands, repo-state evidence gathering, and help entries (backward-compatible; existing `attempt transition` unchanged).
2. Update `scripts/build-guidance.mjs` and `src/lib/adapters.mjs` to generate and install `.factory/stop-rules.md` and the compact pointer.
3. Trim skills and budgeted `README.md` sections, regenerate adapters in this repo, and add `test/guidance-budget.test.mjs`.
4. Existing consumer projects receive `.factory/stop-rules.md` and the compact skill pointers on their next `idefactory upgrade` (preserving any user-edited files per adapter ownership rules).

## Open Questions

1. **`attempt ready` vs `attempt handoff`**: Should `attempt ready <attemptId>` stay strictly `implementing|red-confirmed → verifying` with `attempt handoff <attemptId>` for `verifying → security-checking|awaiting-review`, or should `attempt ready` also advance `verifying → security-checking|awaiting-review` when called a second time? (Proposal/specs currently separate `ready` and `handoff` so each verb has one unambiguous target state.)
2. **Exact byte ceilings**: Are the proposed tiered budgets (8.5 KB core skills / 5.5 KB workflow skills / 3.5 KB focused skills; 16 KB for `README.md` `## Gates and stops`) the right targets, or would you prefer tighter ceilings?
3. **Structured `findings` on `attempt reject`**: Keeping multi-finding structured rejections on `attempt transition ... --evidence-file` avoids complex repeated flags on `attempt reject`; confirm whether a single-finding flag or `--findings-file` on `attempt reject` is desired later.
