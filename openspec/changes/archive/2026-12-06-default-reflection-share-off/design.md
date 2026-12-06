# Design

## Context

See `proposal.md` for motivation. `init` currently writes `reflection.share: on` when it creates `.factory/config.json`; interactive init defaults to yes. `upgrade` asks only when the setting is undecided and reports an existing on/off setting only implicitly. `reflect submit` checks the existing `share-report` project consent before it builds and displays issue content. The generic `publish` approval is not used by reflection submission.

## Goals / Non-Goals

**Goals:**
- Keep the existing project's recorded sharing choice intact during upgrade.
- Make new installs undecided unless the person explicitly opts in.
- Reuse the current reflection consent mechanism and issue builder so the displayed payload cannot drift from the payload submitted.

**Non-Goals:**
- Add a separate per-finding approval action or change the generic publish-approval model.
- Change report fields, detectors, deduplication, or GitHub credentials.

## Decisions

- **Use `undecided` as the new-install default.** An interactive prompt uses no as its default; non-interactive init makes no implicit choice. Existing explicit flags remain available for automation and deliberate opt-in/out.
- **Preserve recorded settings on upgrade and make them visible.** Upgrade reports the existing `reflection.share` value but does not rewrite it. This avoids silently reversing a prior maintainer choice.
- **Render the issue payload before authorization.** Build and validate the same title/body object used by submission before calling the existing `share-report` authorization check, then print it ahead of the decision. Reuse the canonical issue builder rather than duplicating formatting. If authorization is refused, do not send or modify any finding.
- **Keep project consent as the authorization model.** The current code treats `share-report` as project consent and rejects it from `approve`; the issue's “publish approval” wording is interpreted as the existing consent decision. Introducing a separate publish approval would add a new gate and change the approval contract beyond this issue's explicit scope.

## Risks / Trade-offs

- [Risk] Users may mistake the preview for a per-finding approval prompt → Label it as the exact issue payload and retain the clear authorization/refusal result; do not imply that printing authorizes publication.
- [Risk] Existing sharing-on projects continue sharing after upgrade → Preserve the explicit choice but print a notice naming `reflection.share` and the command to turn sharing off.
- [Trade-off] Submission output becomes longer and includes the sanitized report body → The issue requires this disclosure before authorization; the existing body vocabulary excludes project-specific free text.

## Migration Plan

No migration rewrites existing `.factory/config.json` files. New installs start undecided; upgrades preserve recorded on/off values and display their state. A user can explicitly opt in or out with `idefactory reflect share on|off`. Rollback is a normal code rollback; persisted settings remain untouched.
