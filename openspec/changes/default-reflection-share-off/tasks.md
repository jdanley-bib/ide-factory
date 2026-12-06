# Tasks

## 1. Install and upgrade consent behavior

- [x] 1.1 Change new installs to default to `reflection.share: undecided`, make the interactive prompt default to no, preserve explicit flags and existing config files, and add focused tests; verify with `node --import ./support/hermetic-test-env.mjs --test test/reflection-install.test.mjs`.
- [x] 1.2 Preserve recorded on/off settings during upgrade and print a notice naming `reflection.share`; add focused upgrade tests and verify with `node --import ./support/hermetic-test-env.mjs --test test/reflection-install.test.mjs`.

## 2. Publication preview

- [x] 2.1 Print the exact generated issue title and body before the existing `share-report` authorization result, without sending or changing findings when authorization is refused; add regression tests and verify with `node --import ./support/hermetic-test-env.mjs --test test/reflect-submit.test.mjs test/reflection-consent.test.mjs`.

## 3. Integration verification

- [x] 3.1 Validate the completed change strictly and run the focused reflection and help regression suites; verify with `openspec validate default-reflection-share-off --strict --type change` and `node --import ./support/hermetic-test-env.mjs --test test/reflection-install.test.mjs test/reflection-consent.test.mjs test/reflect-submit.test.mjs test/command-help.test.mjs`.
