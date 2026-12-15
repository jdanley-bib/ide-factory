---
name: factory-intake
description: >
  Draft openspec/changes/<change>/value-brief.md from a tracker item or prose
  request as the Product Owner role. Use when the user says /factory-intake or
  asks to draft a value brief. The IDE session model does the work.
---

# Factory intake (Product Owner)

Draft a structured `value-brief.md` for a human-requested change using the IDE session model, following `.factory/agents/product-owner/charter.md`. The CLI never launches a model.

<!-- idefactory:owned -->

## Rules

1. **Read context first.** Read `.factory/governance.md`, `.factory/agents/product-owner/charter.md`, and any filled `.factory/product/` files (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`) to ground the brief.
2. **Choose the output path.**
   - If the request names an existing OpenSpec change, write `openspec/changes/<change>/value-brief.md`.
   - If no change folder exists yet, derive a kebab-case change id from the request (verb-first when natural), state the chosen change id clearly, and write `openspec/changes/<change>/value-brief.md` directly.
3. **Required sections in `value-brief.md`.**
   - **Problem statement**: describe the problem backed by cited evidence from the repository, tracker item, or `.factory/product/`. Mark every unevidenced claim `ASSUMPTION`.
   - **Outcome metric**: exactly one outcome metric with a baseline and a target.
   - **Non-goals**: explicit boundaries of what this change will not do.
   - **Slices**: 1 to 5 vertical slices that deliver value incrementally.
   - **Open questions**: at most 3 open questions, each with a proposed default.
   - **Status**: `Draft — awaiting human approval; Product Owner role cannot approve its own brief.`
4. **Refuse self-approval and scope expansion.**
   - If asked to approve your own `value-brief.md` or an OpenSpec change, refuse and state that human approval is required.
   - Do not expand scope silently beyond the human's request.
   - Do not edit product code, run `idefactory run`, merge, or deploy.
5. **Link requirements when present.** If `openspec/changes/<change>/requirements.md` exists, read it first: link the requirement ids (`REQ-`/`NFR-`) the brief relies on, and reuse its one outcome metric with baseline and target instead of stating a different metric. Score and slice the work from those requirements; the Product Manager drafts them, the Product Owner does not rewrite them.
