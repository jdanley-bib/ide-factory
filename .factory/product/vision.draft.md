<!-- idefactory:template:unfilled -->
# Product Vision (Draft)

Review this draft and promote/merge into `.factory/product/vision.md` (removing the unfilled marker) to accept.

## Who this product serves
- Software engineers and teams using IDE-native AI coding assistants — Grok Build (Cursor), GitHub Copilot, Claude Code, and Cline — who want structured, spec-driven delivery with shared team memory [SOURCE: README.md].
- Technical leads and reviewers who need verifiable checks, separate-identity review, and human governance gates on AI-assisted changes [SOURCE: README.md, openspec/specs/guided-build/spec.md].

## Core problem and value
- Provides an IDE-native software factory orchestrator where the human defines what to build in OpenSpec, `.factory/work/` is the single execution queue, and the IDE's own session model does the work without the CLI launching a model process [SOURCE: README.md, AGENTS.md, openspec/config.yaml].
- Gives every role a bounded, role-scoped packet with shared team memory (`.factory/`), machine-verifiable check attestations, and recoverable finalization [SOURCE: openspec/specs/shared-team-state/spec.md, openspec/specs/guided-build/spec.md].

## Non-goals
- Launching an autonomous model process or continuous build loop from the CLI [SOURCE: README.md, openspec/specs/guided-build/spec.md].
- Inventing products from the web or replacing human-authored OpenSpec proposals [SOURCE: openspec/config.yaml, .cursor/rules/factory.mdc].
- Modifying `.squad/` if present or shipping `GOLDEN_RULES.md` [SOURCE: openspec/config.yaml].
- Acting as a general-purpose CI runner or merge bot; the agent never merges pull requests [SOURCE: .cursor/rules/factory.mdc].
