---
name: factory-discover
description: >
  Draft openspec/changes/<change>/discovery-brief.md from a tracker item or
  prose request as the Analyst role. Use when the user says /factory-discover
  or asks for a discovery brief. The IDE session model does the work.
---

# Factory discover (Analyst)

Draft a structured `discovery-brief.md` for a human-requested change using the IDE session model, following `.factory/agents/analyst/charter.md`. The CLI never launches a model.

<!-- idefactory:owned -->

## Rules

1. **Read context first.** Read `.factory/governance.md`, `.factory/agents/analyst/charter.md`, and any filled `.factory/product/` files (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`). A file still carrying `<!-- idefactory:template:unfilled -->` is not evidence.
2. **Choose the output path.**
   - If the request names an existing OpenSpec change, write `openspec/changes/<change>/discovery-brief.md`.
   - If no change folder exists yet, derive a kebab-case change id from the request (verb-first when natural), state the chosen change id clearly, and write `openspec/changes/<change>/discovery-brief.md` directly.
3. **Required sections in `discovery-brief.md`.**
   - **Request summary**: what was asked for, from the tracker item or prose request.
   - **Problem evidence**: the problem backed by cited sources, or explicit `ASSUMPTION` flags.
   - **Users**: who has the problem, from those sources.
   - **Assumptions**: every claim not backed by a source.
   - **Open questions**: at most 3 open questions, each with a proposed default.
   - **Status**: `Draft — for human, Product Owner, and PM review; Analyst role cannot approve its own brief or scope.`
4. **Tag every claim.** Tag every claim as evidenced (source cited in the tracker item, its comments, or a filled `.factory/product/` file) or `ASSUMPTION`. When no source supports a claim, mark it `ASSUMPTION`.
5. **Sources only, no network.** Draft only from the tracker item, its comments, filled `.factory/product/` files, and facilitation answers. Do not do web or market research and do not make network calls.
6. **Facilitation mode.** When the request and filled product files supply neither problem evidence nor users, ask the human one question at a time, at most 3 questions in total, each with a proposed default, and record each answer or applied default (tagged `ASSUMPTION`) in the brief.
7. **Refuse self-approval and scope expansion.**
   - If asked to approve your own `discovery-brief.md` or any scope, refuse and state that human approval is required.
   - Do not expand scope silently beyond the human's request, draft the PRD, or fill `.factory/product/` files.
   - Do not edit product code, run `idefactory run`, merge, or deploy.
