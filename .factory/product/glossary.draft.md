<!-- idefactory:template:unfilled -->
# Domain Glossary (Draft)

Review this draft and promote/merge into `.factory/product/glossary.md` (removing the unfilled marker) to accept.

## Terms
- **OpenSpec change**: A human-authored planning unit under `openspec/changes/<name>/` containing `proposal.md`, delta `specs/`, `design.md`, and `tasks.md` [SOURCE: openspec/config.yaml, .claude/skills/openspec-propose/SKILL.md].
- **Work item**: One executable unit under `.factory/work/items/` synced from an OpenSpec `tasks.md` checkbox; `.factory/work/` is the only execution queue [SOURCE: README.md, src/lib/work.mjs].
- **Attempt**: A persisted execution try for a work item moving through validated states (`assigned`, `implementing`, `verifying`, `security-checking`, `awaiting-review`, `accepted`, `rejected`, `finalized`) [SOURCE: openspec/specs/guided-build/spec.md, src/lib/attempt.mjs].
- **Work packet / Orchestration request**: The single-role prompt printed by `idefactory next` or `idefactory run` carrying that role's charter/history paths, product context excerpts, change `Why`, scenarios, required/advisory checks, and standing decisions [SOURCE: src/lib/queue.mjs, src/lib/orchestrate.mjs].
- **Verification attestation**: A CLI-written passing or failing check record produced by `idefactory verify run` bound to a clean git HEAD; caller-supplied pass booleans are rejected [SOURCE: openspec/specs/guided-build/spec.md].
- **Authority level (`agent`, `independent`, `human`)**: Who may execute a recovery or gate option — implementing agent, an identity other than the implementer, or a person [SOURCE: .cursor/rules/factory.mdc, README.md].
- **State location (`local` vs `project`)**: Configured in `.factory/config.json`; `local` keeps machine run state in `idefactory/` under the git common directory and out of the worktree, while human records stay in `.factory/` [SOURCE: README.md, openspec/specs/shared-team-state/spec.md].
- **Lockout**: A governance stop written on integrity violations (`identity-conflict`, `untrusted-evidence`) or at the rejection cap (`retry-cap`) [SOURCE: openspec/specs/guided-build/spec.md].
- **Adapter**: Tool-specific generated files (rules, skills, commands, agent prompts, instruction sections) synced for Grok Build, Copilot, Claude Code, and Cline via `src/lib/adapters.mjs` [SOURCE: README.md, src/lib/adapters.mjs].
