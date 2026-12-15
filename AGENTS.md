<!-- idefactory:start -->
## IDE Factory

This project uses the IDE-native factory. Team memory is `.factory/`. The human defines work in OpenSpec. `.factory/work/` is the only execution queue. The IDE's own model does the work.

- Grok Build rule: `.cursor/rules/factory.mdc`
- Cline rule: `.cline/rules/factory.md`
- Skills: `factory-coordinator`, `factory-intake`, `factory-discover`, `factory-requirements`, `factory-triage`, `factory-openspec`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-scrap`
- Commands: `/factory-status`, `/factory-intake`, `/factory-discover`, `/factory-requirements`, `/factory-triage`, `/factory-plan`, `/factory-build`, `/factory-run`, `/factory-full`, `/factory-review`, `/factory-scrap`
- Read `.factory/governance.md` for the operational baseline.
- Product context: `.factory/product/` (vision, personas, glossary, constraints, codebase map) when filled; packets excerpt filled files.
- Append to `.factory/decisions.md` and agent histories. Do not truncate them.
- Gate freeze: do not add a gate, check, or lockout without a statement, in the proposal that adds it, of the observed friction or outcome it serves and the cost it adds, under `## Outcome and cost`. Existing gates stay as they are.
<!-- idefactory:end -->



