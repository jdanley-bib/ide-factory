# Personas

## Primary personas
- **Human Product / Tech Owner**: Owns product scope, approves `value-brief.md` drafts and OpenSpec proposals, confirms project setup (`idefactory setup`), approves external-effect or human-gated actions (`idefactory approve`), and reviews/merges pull requests.
- **Product Owner Agent (`product-owner`)**: Drafts `openspec/changes/<change>/value-brief.md` via `/factory-intake` (problem with evidence or `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1–5 vertical slices, at most 3 open questions with defaults). Does not implement product code, approve its own brief, expand scope silently, merge, or deploy.
- **Implementing IDE Agent (Engineer / Test Engineer)**: Executes one role-scoped work packet at a time in the IDE session, writes code and validating tests, runs `idefactory verify run`, and records transition evidence via `--evidence-file`.
- **Independent Reviewer / Security Reviewer**: Reviews work under an identity distinct from the implementer, checks each scenario against the diff and validating tests, and accepts or rejects with structured findings.

## Secondary stakeholders
- **Lead / Architect / Scribe Roles**: Participate in the default eight-role roster in `.factory/team.md` alongside Product Owner, Engineer, Test Engineer, Security Reviewer, and Reviewer; Scribe records history and is explicitly marked as not implementing product code.
- **Cloud Automation Operator**: Runs `idefactory` in cloud/board-driven workflows (for example Azure DevOps work items linked to OpenSpec changes) and verifies acceptance via `docs/cloud-acceptance.md`.
- **Repository Maintainer / Auditor**: Assumption: relies on append-only `.factory/decisions.md`, `idefactory doctor`, `idefactory autonomy report`, and `idefactory insights` to audit governance and delivery friction.
