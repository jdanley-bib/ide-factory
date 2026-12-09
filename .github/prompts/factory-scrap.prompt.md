---
description: Preview and scrap an OpenSpec change and all associated .factory/ metadata after human confirmation
agent: factory
---

Follow the factory-scrap skill.

Run `idefactory scrap <change> --dry-run --json` first, show the human the full removal inventory plus any active lockout, local `factory/<change>` branch, or remote work item/PR warnings, and wait for explicit human confirmation (`--by`, `--reason`, `--confirm`, and optional `--delete-branch`) before executing a mutating scrap. Never scrap a change autonomously.

<!-- idefactory:owned -->
