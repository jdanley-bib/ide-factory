# Personas

## Primary personas
- **Human Product / Tech Owner**: Authors OpenSpec proposals, confirms project setup (`idefactory setup`), approves external-effect or human-gated actions (`idefactory approve`), and reviews/merges pull requests.
- **Implementing IDE Agent (Engineer / Test Engineer)**: Executes one role-scoped work packet at a time in the IDE session, writes code and validating tests, runs `idefactory verify run`, and records transition evidence via `--evidence-file`.
- **Independent Reviewer / Security Reviewer**: Reviews work under an identity distinct from the implementer, checks each scenario against the diff and validating tests, and accepts or rejects with structured findings.

## Secondary stakeholders
- **Lead / Architect / Scribe Roles**: Participate in the default seven-role roster in `.factory/team.md`; Scribe records history and is explicitly marked as not implementing product code.
- **Cloud Automation Operator**: Runs `idefactory` in cloud/board-driven workflows (for example Azure DevOps work items linked to OpenSpec changes) and verifies acceptance via `docs/cloud-acceptance.md`.
- **Repository Maintainer / Auditor**: Assumption: relies on append-only `.factory/decisions.md`, `idefactory doctor`, `idefactory autonomy report`, and `idefactory insights` to audit governance and delivery friction.
