# Proposal

## Why

New installs currently enable reflection sharing, so a first `reflect submit` can file an issue under the GitHub account of whoever runs it. New adopters should keep findings local until they explicitly opt in, and should be able to inspect the exact issue content before a reflection is published.

## What Changes

- New installs record `reflection.share: undecided`; interactive init asks once with no as the default, while non-interactive init leaves sharing undecided.
- `reflect submit` refuses while sharing is undecided and points to `idefactory reflect share on`.
- Reflection submission and its authorization output disclose the exact issue title and body before an approval decision or GitHub write.
- Upgrading an existing project preserves its recorded sharing setting and prints a notice about `reflection.share`.
- Out of scope: removing reflection, changing its detectors or redaction rules, or changing the content of reflection reports.

## Outcome and cost

No new gate, check, or lockout is added; the existing `share-report` consent remains authoritative. The conservative default and pre-publication disclosure address unintended data egress, at the cost of one explicit opt-in for new installs and additional notice/preview output.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reflection-sharing`: change new-install defaults and ensure upgrade and submission behavior make sharing opt-in and visible.
- `self-reflection`: disclose the exact generated issue title and body before reflection publication is authorized.

## Impact

Likely implementation areas are `src/lib/install.mjs`, `src/lib/run.mjs`, `src/lib/reflection-consent.mjs`, and `src/lib/reflect-command.mjs`, with focused coverage in the reflection install, consent, and submit tests. Reflection submission currently uses the `share-report` project-consent action rather than the generic `publish` action; this proposal preserves that authorization model and treats the issue's “publish approval” as the existing consent decision.
