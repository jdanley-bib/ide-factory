---
description: Draft openspec/changes/<change>/discovery-brief.md from a tracker item or prose request
agent: factory
---

Follow the factory-discover skill.

Act as the Analyst role (`.factory/agents/analyst/charter.md`) and draft `openspec/changes/<change>/discovery-brief.md` from the tracker item, its comments, and filled `.factory/product/` files. If no change folder exists yet, derive a kebab-case change id and write `openspec/changes/<change>/discovery-brief.md` directly. Include a request summary, problem evidence, users, assumptions, and at most 3 open questions with proposed defaults, tagging every claim evidenced (source cited) or `ASSUMPTION`. Use facilitation mode (one question at a time, at most 3, each with a default) when the input supplies neither problem evidence nor users. Make no network calls, refuse to approve your own brief or scope, do not draft the PRD, and present the draft for human, Product Owner, and PM review.

<!-- idefactory:owned -->
