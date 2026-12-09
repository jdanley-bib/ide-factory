# Constraints

## Privacy and data handling
- Reflection reports (when opt-in sharing is enabled) must hold only detector name, stop code/command name, counts/rates, dates without time, factory version, and tool labels — never project, change, task, path, URL, person, note, or free text.
- Secret scanning (`npm run secretlint` using `secretlint`) is enforced across the repository to prevent committing secrets.
- No web research or external model API calls from the CLI; the IDE session model performs all model work.

## Regulatory and compliance
- External effects (publish, deploy, spend, account creation) require `idefactory authorize` to report `authorized: true` via a human-recorded approval (`idefactory approve`); agents never approve their own work or run `approve` for themselves.
- Separate-identity review is mandatory: completion fails closed when reviewer id equals implementer id, and strict governance (policy version 2) requires a verified principal subject for reviewers.
- Append-only audit records: `.factory/decisions.md` and agent histories must never be truncated.
- Gate freeze: no new gate, check, or lockout may be added without an `## Outcome and cost` section in the OpenSpec proposal.

## Runtime and compatibility constraints
- Pure Node.js ESM (`"type": "module"`, `engines.node >= 20`) with zero runtime dependencies (only `devDependencies` in `package.json`).
- Cross-platform Windows/POSIX safety: spawn commands with `shell: false` and argv arrays, and accept UTF-8 BOM and UTF-16LE BOM for `--evidence-file` inputs written by Windows PowerShell 5.1.
- Installing or upgrading must preserve existing decisions, agent histories, human-authored `.factory/product/` files, and user-edited adapter files.
- Financial calculation rules: Assumption: not applicable to `ide-factory` itself beyond optional token/cost budget tracking in run sessions.
