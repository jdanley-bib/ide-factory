---
description: Investigate a defect read-only, record a structured triage packet, and stop at a human gate
agent: factory
---

Follow the factory-triage skill.

Investigate the defect read-only using the IDE session model, record a schema-valid triage packet with `idefactory triage record <change> --packet-file <temp-file> --json` (including RCA with Proven/Assumed/Suspected, deterministic repro and why naive repros miss it, introducing candidates with calibrated confidence, fix vs no-fix recommendation with minimal scope options, open questions, and explicit out-of-scope), optionally draft `proposal.md` and `design.md`, and stop at the `triage-approval-required` human gate. Do not edit product code, claim Ready work, open a pull request, or start `idefactory run`.

<!-- idefactory:owned -->
