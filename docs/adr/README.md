# Architecture decisions (ADR)

One file per decision: `NNNN-short-title.md`, format of the harness template
([`.harness/docs/adr/TEMPLATE.md`](../../.harness/docs/adr/TEMPLATE.md)): Context → Options → Decision →
Consequences. Status: Proposed · Accepted · Superseded by NNNN. A decision that is not in an ADR is not a decision.
An accepted ADR is never rewritten: it is superseded, or amended with a dated note at the end of the file.

Every external fact cites an official source read on the date given in the ADR. What could not be verified is listed
under "Open questions" of the ADR, never stated as a fact.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-architecture-and-package-layout.md) | Architecture and package layout: four packages, New Backend System, gcp-core as a service | Accepted |
| [0002](0002-looker-and-google-data-access.md) | Looker and Google data access: groups write, Looker API 4.0 read-only, licence tier derived from permissions | Accepted |
| [0003](0003-spec-alignment-with-the-suite.md) | Specification aligned with the suite: shadow mode, PostgreSQL 16, `/v1`, simulators, licence tiers | Accepted |
| [0004](0004-configuration-as-code-and-genericity.md) | Configuration as code and genericity | Accepted |
| [0005](0005-proxy-mode-external-control-plane.md) | `proxy` mode: kept as an option, `native` implemented first | Proposed |

The lot plan that implements these decisions is [`docs/LOTS.md`](../LOTS.md).
