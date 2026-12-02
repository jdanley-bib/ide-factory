## ADDED Requirements

### Requirement: An attempt needs no method
An attempt SHALL need no method record. A `no-red` method SHALL exist only when it is proposed with `idefactory method propose`. An attempt with no method record SHALL be judged on its check evidence alone.

#### Scenario: No record
- **WHEN** a `code` attempt has no method record and requires `unit`
- **THEN** the transition into `verifying` is accepted

#### Scenario: Optional proposal
- **WHEN** an engineer proposes a `no-red` method on an attempt
- **THEN** the proposal is validated and recorded under the existing rules

### Requirement: A method satisfies no gate
A recorded `no-red` method SHALL NOT be needed for any transition, SHALL NOT waive passing verification, distinct review, lockouts, or human gates, and SHALL NOT be described as a red that ran or as an exception.

#### Scenario: Verification still required
- **WHEN** a method covers `unit` and no passing `unit` record exists at the current clean HEAD
- **THEN** completion fails naming `unit`

#### Scenario: Method is not described as a red
- **WHEN** status or a reviewer packet shows an attempt with a method
- **THEN** it does not say a red ran or that an exception exists for a covered kind

## REMOVED Requirements

### Requirement: Method defaults to red-first
**Reason**: There is no default red-first method to fall back to, because no gate requires a red.
**Migration**: Use `An attempt needs no method`.

### Requirement: Method satisfies red only for covered kinds
**Reason**: A method no longer satisfies a red requirement, because none exists.
**Migration**: Use `A method satisfies no gate`.

### Requirement: Guidance explains the choice
**Reason**: Shipped guidance no longer presents red-first as the default or asks the engineer to choose a method.
**Migration**: The method commands stay documented in `idefactory help method propose`. Guidance for the optional red is in `scenario-driven-build`.
