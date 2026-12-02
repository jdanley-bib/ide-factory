---
name: factory-tdd
description: >
  Write the code that satisfies a factory task's scenarios, with the tests that
  validate them in the same attempt. Use when factory-build is implementing a task.
---

# Factory validating tests

<!-- idefactory:owned -->

The IDE session model does the work.

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help verify run` lists the check flags. Add `--json` for structured output. Do not read the CLI source to learn usage.

The goal is the business behavior in the packet's Scenarios section. The tests validate that behavior. No test is written first, and no failing test is required before production code.

1. Restate each scenario in the packet as one observable behavior.
2. Write the minimum production code that delivers the behavior.
3. Add or update the tests that assert each scenario's WHEN and THEN, in this attempt.
4. Run `idefactory verify run <attemptId> --check <kind>` for each required check and keep the output. Stop if the command names `infrastructure-failure`.
5. If a test fails, fix the code or the test so the scenario is delivered and validated. Do not weaken an existing test to make it pass.
6. Do not add production code for behavior no scenario asks for.
7. Do not put a verification result on an attempt transition.
8. A `vacuous-red` result from an optional red run means the behavior already exists. Work continues: the scenario is satisfied, and its test validates it.

Red is optional evidence. To record one, write a test that fails for the missing behavior, run `idefactory verify run <attemptId> --check <kind> --red`, and read the failure. A red is stored as evidence and gates nothing. A red that is not genuine, because it was recorded after implementation or failed on a fixture error, is withdrawn with `idefactory red invalidate` (see `factory-build`). The withdrawal grants nothing, and a waiver does not replace passing verification, distinct review, or lockouts.
