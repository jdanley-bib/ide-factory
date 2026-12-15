---
name: factory-requirements
description: >
  Draft openspec/changes/<change>/requirements.md from the discovery brief
  as the Product Manager role. Use when the user says /factory-requirements
  or asks for a requirements brief. The IDE session model does the work.
---

# Factory requirements (Product Manager)

Draft a structured `requirements.md` for a human-requested change using the IDE session model, following `.factory/agents/product-manager/charter.md`. The CLI never launches a model.

<!-- idefactory:owned -->

## Rules

1. **Read context first.** Read `.factory/governance.md`, `.factory/agents/product-manager/charter.md`, the change's `discovery-brief.md` when present, and any filled `.factory/product/` files (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`). A file still carrying `<!-- idefactory:template:unfilled -->` is not evidence.
2. **Choose the output path.**
   - If the request names an existing OpenSpec change, write `openspec/changes/<change>/requirements.md`.
   - If no change folder exists yet, derive a kebab-case change id from the request (verb-first when natural), state the chosen change id clearly, and write `openspec/changes/<change>/requirements.md` directly.
3. **Discovery first.** When `discovery-brief.md` exists for the change, draft from it as the primary input. When no discovery brief exists, ask the human for a discovery brief or confirmation to proceed without it, and record the choice in the brief.
4. **Required sections in `requirements.md`.**
   - **Goals**: what the change must achieve, from the discovery brief.
   - **Outcome metric**: exactly one metric with a baseline and a target. The Product Owner reuses it in the value brief.
   - **Functional requirements**: what the product must do, each with a stable `REQ-<nnn>` id, assigned in document order and kept when wording is edited. OpenSpec scenarios cite these ids.
   - **Non-functional requirements**: quality constraints, each with a stable `NFR-<nnn>` id.
   - **Regulatory and privacy constraints**: compliance limits the requirements must respect.
   - **Non-goals**: explicit boundaries of what this change will not do.
   - **Status**: `Draft — for human, Product Owner, and Architect review; Product Manager role cannot approve its own brief or scope.`
5. **Tag every claim.** Tag every goal and requirement as evidenced (source cited in the discovery brief, tracker item, or filled `.factory/product/` file) or `ASSUMPTION`.
6. **Sources only, no network.** Draft only from the discovery brief, the tracker item and its comments, filled `.factory/product/` files, and the human's answers. Do not do web or market research and do not make network calls.
7. **Refuse self-approval and scope expansion.**
   - If asked to approve your own `requirements.md` or any scope, refuse and state that human approval is required.
   - Do not score or slice work (the Product Owner owns that) and do not design the architecture (the Architect owns that).
   - Do not edit product code, run `idefactory run`, merge, or deploy.
