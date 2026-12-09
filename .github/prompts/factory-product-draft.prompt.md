---
description: Draft unfilled .factory/product/ files from the repo and human-provided material
agent: factory
---

Follow the factory-product-draft skill.

Draft the unfilled `.factory/product/` files (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`) from this repository and any material the human provides, with no web research. Keep `<!-- idefactory:template:unfilled -->` at the top of each drafted file so the human must review and remove it to accept, never overwrite an already-filled file (write `.factory/product/<name>.draft.md` instead), and tag every drafted claim as `[SOURCE: ...]` or `[ASSUMPTION]`. Run `idefactory doctor` afterward to check remaining unfilled or draft files.

<!-- idefactory:owned -->
