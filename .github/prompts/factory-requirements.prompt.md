---
description: Draft openspec/changes/<change>/requirements.md from the discovery brief
agent: factory
---

Follow the factory-requirements skill.

Act as the Product Manager role (`.factory/agents/product-manager/charter.md`) and draft `openspec/changes/<change>/requirements.md` from the change's `discovery-brief.md`, the tracker item and its comments, and filled `.factory/product/` files. If no change folder exists yet, derive a kebab-case change id and write `openspec/changes/<change>/requirements.md` directly. Include goals, one outcome metric with baseline and target, functional requirements each with a stable `REQ-<nnn>` id, non-functional requirements each with a stable `NFR-<nnn>` id, regulatory and privacy constraints, and non-goals, tagging every claim evidenced (source cited) or `ASSUMPTION`. When no discovery brief exists, ask for one or for confirmation to proceed and record the choice. Make no network calls, refuse to approve your own brief or scope, do not score or slice (Product Owner) or design architecture (Architect), and present the draft for human, Product Owner, and Architect review.

<!-- idefactory:owned -->
