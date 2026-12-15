# Personas

## Primary personas
- **Human Product / Tech Owner**: Owns product scope, approves `value-brief.md` drafts and OpenSpec proposals, confirms project setup (`idefactory setup`), approves external-effect or human-gated actions (`idefactory approve`), and reviews/merges pull requests.
- **Product Owner Agent (`product-owner`)**: Drafts `openspec/changes/<change>/value-brief.md` via `/factory-intake` with evidence or `ASSUMPTION` tags, one outcome metric, non-goals, slices, and open questions; does not implement code or approve its own brief.
- **Analyst Agent (`analyst`)**: Drafts `openspec/changes/<change>/discovery-brief.md` via `/factory-discover` from the tracker item, its comments, and filled `.factory/product/` files, tagging every claim evidenced or `ASSUMPTION`; makes no network calls and does not implement code or approve scope.
- **Product Manager Agent (`product-manager`)**: Drafts `openspec/changes/<change>/requirements.md` via `/factory-requirements` from the discovery brief, the tracker item, and filled `.factory/product/` files, with stable `REQ-`/`NFR-` ids, one outcome metric, and regulatory/privacy constraints; does not score or slice, design architecture, implement code, or approve its own brief.
- **Implementing IDE Agent (Engineer / Test Engineer)**: Executes one role-scoped work packet at a time in the IDE session, writes code and validating tests, runs `idefactory verify run`, and records transition evidence via `--evidence-file`.
- **Independent Reviewer / Security Reviewer**: Reviews work under an identity distinct from the implementer, checks each scenario against the diff and validating tests, and accepts or rejects with structured findings.

## Secondary stakeholders
- **Lead / Architect / Scribe Roles**: Participate in the default ten-role roster in `.factory/team.md` alongside Product Owner, Analyst, Product Manager, Engineer, Test Engineer, Security Reviewer, and Reviewer; Scribe records history and is explicitly marked as not implementing product code.
- **Cloud Automation Operator**: Runs `idefactory` in cloud/board-driven workflows (for example Azure DevOps work items linked to OpenSpec changes) and verifies acceptance via `docs/cloud-acceptance.md`.
- **Repository Maintainer / Auditor**: Assumption: relies on append-only `.factory/decisions.md`, `idefactory doctor`, `idefactory autonomy report`, and `idefactory insights` to audit governance and delivery friction.
