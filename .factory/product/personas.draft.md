<!-- idefactory:template:unfilled -->
# Personas (Draft)

Review this draft and promote/merge into `.factory/product/personas.md` (removing the unfilled marker) to accept.

## Primary personas
- **Human Product / Tech Owner**: Authors OpenSpec proposals, confirms project setup (`idefactory setup`), approves external-effect or human-gated actions (`idefactory approve`), and reviews/merges pull requests [SOURCE: AGENTS.md, .cursor/rules/factory.mdc, README.md].
- **Implementing IDE Agent (Engineer / Test Engineer)**: Executes one role-scoped work packet at a time in the IDE session, writes code and validating tests, runs `idefactory verify run`, and records transition evidence via `--evidence-file` [SOURCE: openspec/specs/guided-build/spec.md, .cursor/rules/factory.mdc].
- **Independent Reviewer / Security Reviewer**: Reviews work under an identity distinct from the implementer, checks each scenario against the diff and validating tests, and accepts or rejects with structured findings [SOURCE: openspec/specs/guided-build/spec.md, openspec/specs/shared-team-state/spec.md].

## Secondary stakeholders
- **Lead / Architect / Scribe Roles**: Participate in the default seven-role roster in `.factory/team.md`; Scribe records history and is explicitly marked as not implementing product code [SOURCE: openspec/specs/shared-team-state/spec.md].
- **Cloud Automation Operator**: Runs `idefactory` in cloud/board-driven workflows (for example Azure DevOps work items linked to OpenSpec changes) and verifies acceptance via `docs/cloud-acceptance.md` [SOURCE: .cursor/rules/factory.mdc, README.md].
- **Repository Maintainer / Auditor**: Relies on append-only `.factory/decisions.md`, `idefactory doctor`, `idefactory autonomy report`, and `idefactory insights` to audit governance and delivery friction [SOURCE: README.md, openspec/specs/shared-team-state/spec.md] [ASSUMPTION].
