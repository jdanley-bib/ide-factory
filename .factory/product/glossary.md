# Domain Glossary

## Terms
- **OpenSpec change**: A human-authored planning unit under `openspec/changes/<name>/` containing `proposal.md`, delta `specs/`, `design.md`, and `tasks.md`.
- **Work item**: One executable unit under `.factory/work/items/` synced from an OpenSpec `tasks.md` checkbox; `.factory/work/` is the only execution queue.
- **Attempt**: A persisted execution try for a work item moving through validated states (`planned`, `assigned`, `implementing`, `red-confirmed`, `verifying`, `security-checking`, `awaiting-review`, `accepted`, `rejected`, `abandoned`, `finalized`, `finalize-failed`).
- **Work packet / Orchestration request**: The single-role prompt printed by `idefactory next` or `idefactory run` carrying that role's charter/history paths, product context excerpts, change `Why`, scenarios, required/advisory checks, and standing decisions.
- **Verification attestation**: A CLI-written passing or failing check record produced by `idefactory verify run` bound to a clean git HEAD; caller-supplied pass booleans are rejected.
- **Authority level (`agent`, `independent`, `human`)**: Who may execute a recovery or gate option — implementing agent, an identity other than the implementer, or a person.
- **State location (`local` vs `project`)**: Configured in `.factory/config.json`; `local` keeps machine run state in `idefactory/` under the git common directory and out of the worktree, while human records stay in `.factory/`.
- **Lockout**: A governance stop written on integrity violations (`identity-conflict`, `untrusted-evidence`) or at the rejection cap (`retry-cap`).
- **Adapter**: Tool-specific generated files (rules, skills, commands, agent prompts, instruction sections) synced for Grok Build, Copilot, Claude Code, and Cline via `src/lib/adapters.mjs`.
