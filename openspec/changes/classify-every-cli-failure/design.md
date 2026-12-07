# Design

## Context

`src/cli.mjs` delegates to `src/lib/run.mjs`. The dispatcher's `recordFailure` currently builds reports for a limited command set, records mapped errors as blocked stops, and records unmapped mutating errors as `command.error` with `unclassified`. Some handlers return a non-zero code without throwing; exit 2 is the normal IDE-role handoff. The insights friction metric currently counts every `command.error`, and the reflection detector selects its hits the same way. The event logger warns rather than undoing an action on append failure.

## Goals / Non-Goals

**Goals:** Use one classification contract across thrown and returned outcomes, preserve existing authority and state checks, and keep historical event analytics accurate.

**Non-Goals:** Create recovery commands, grant authority, change exit codes, rewrite historical event logs, or make logging succeed when the filesystem does not permit it.

## Decisions

1. Inventory explicit throws and non-throwing non-zero returns in the entry, dispatcher, and library code. Map known refusals at their source to existing invariants or documented usage codes; use a documented conservative unexpected-failure code for genuinely unexpected errors. A generic catch-all alone would conceal specific, actionable causes.
2. Normalize failures at the dispatch boundary so text, JSON, and the event use the same code and recovery data. Preserve existing JSON report fields, diagnostics, and exit codes. Preserve zero-exit output except for successful help documentation about failure codes and audit events. Handle early parsing and help failures as well as dispatch errors. Represent exit 2 as the existing role handoff, not an infrastructure error. Returning only formatted text from each handler would allow outputs and events to diverge.
3. Emit a single sanitized `command.error` per non-zero outcome in an initialized project. Preserve existing deduplicated `blocked.recorded` events and per-item blocked reports where already required: they carry stop metrics and current recovery state that the command event does not replace. Do not add duplicate blocked stops. A read-only command changes no operational state; the classified event is its sole permitted write on non-zero exit. Successful read-only commands leave no file changes. Read-only commands do not take a writer lease except `attempt repoint` preview and `tools add`, `tools remove`, and `tools set` dry runs, which retain their existing leases and held-lease refusals. When logging is unavailable, surface the existing warning alongside the original failure. Outside an initialized project do not create factory state solely to log a failure.

   Retained refusal scenarios that prohibit writes refer to operational state; the classified event and any already-required blocked-stop records are the exceptions. Successful no-write scenarios retain their stricter no-file-change behavior. Existing required retry and recovery state changes on failing mutating commands remain: verification failure diagnostics and retry counts, retry-cap session closure, and the capped review-rejection retry count. Existing partial progress also remains: init and upgrade apply nonconflicting work and stage conflict files on exit 3, and reflect submit retains earlier published and recorded issues when a later submission fails. Classification introduces no additional operational-state changes.
4. Filter insights and the reflection detector to historical missing or `unclassified` codes, not all command errors; preserve old records unchanged. Otherwise new classified events inflate both the metric and detector. Cover mixed historical and classified input, not just an empty fixture.
5. Use existing recovery commands and authority checks. A usage code can point to the matching help command; an unexpected failure without a supported command must say so and avoid claiming safe retry. Never interpolate evidence or secrets into events or durable blocked records.

## Risks / Trade-offs

- [Error inventory misses a branch] → Pair a source inventory with conformance cases for each failure family, returned failures, parsing, help, and exit 2.
- [Event append fails or no initialized project exists] → Report append failure explicitly; no event is guaranteed in either condition.
- [Changing output breaks clients] → Preserve exit codes, existing JSON fields, diagnostics, and zero-exit output apart from the approved help documentation; test text and JSON for representative existing commands.
- [New events distort analytics or leak content] → Filter both insights and reflection and test sanitized events containing secret-like inputs.

## Migration Plan

Ship the code, documentation, and tests together. Old unclassified events remain visible as historical friction; new classified events are excluded. Roll back by reverting the implementation and documentation together; stored events remain readable and require no migration.
