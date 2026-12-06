# Operator decisions

The operator's **standing** decisions, read by every agent before it acts. Only rows `in force` bind. A decision
given in a comment or in chat is not one until it is recorded here: the agent that receives it adds the row in its
next commit, quotes the source (link, date), and until then says "recorded: not yet". A new decision that contradicts
one in force names it: the old row becomes `replaced by <date>` (a freeze that ends: `lifted <date>`), so a scope key
has at most one row `in force` (`.harness/scripts/decisions-check.py`, run by the docs job; delete this file to
switch the rule off).

Newest first. Scope key: short and stable (`children.max`, `merge.policy`). One sentence per decision. Status:
`in force`, `replaced by <date>` or `lifted <date>`. Not here: architecture decisions (`docs/adr/`) and one-off
answers that are not standing rules.

| Date | Scope key | Decision | Source | Status |
|---|---|---|---|---|
| 2026-12-06 | `suite.core-shape` | D2: the shared foundation `gcp-core` is a service (`gcpCoreServiceRef`) plus libraries, not a plugin; Cloud Identity groups, directory, notifications, shadow write boundary, advisory lock, CSV and the React kit come from it; the Looker API 4.0 client stays in this repository. | Operator, session of 2026-12-06 (SUITE.md §4); ADR 0001 | in force |
| 2026-12-06 | `packages.scope` | D4: npm scope `@belayline`, packages `@belayline/backstage-plugin-looker-core-admin`, its `-backend` and `-common` packages, and `@belayline/backstage-plugin-scaffolder-backend-module-looker-core-admin`. | Operator, session of 2026-12-06 (SUITE.md §2); ADR 0001 | in force |
| 2026-12-06 | `packages.publication` | D5: until npm publication, `gcp-core` packages are consumed through a Yarn 4 git dependency pinned to a commit; a bump of that commit is a normal change. | Operator, session of 2026-12-06 (SUITE.md §2) | in force |
| 2026-12-06 | `adopter.integration` | D12: the repository ships a public adopter contract changed backward compatibly: `HOW_TO_INTEGRATE.md` (ending with "report upstream"), `templates/app-config.example.yaml`, backend and frontend wiring templates, Terraform IAM, GitLab and GitHub CI templates, `docs/iam-permissions.md`, plus the three Scaffolder templates of the spec. | Operator, session of 2026-12-06 (SUITE.md §6) | in force |
| 2026-12-06 | `fork.upstream-issues` | Q8: forks record `Upstream issues: ask`; a problem, missing hook or hard-coded value found while integrating is reported upstream before any local patch (upstream first). | Operator, session of 2026-12-06 (SUITE.md §7) | in force |
| 2026-12-06 | `writes.shadow-default` | Every external write (Cloud Identity membership add or remove, reclamation) goes through the shadow write boundary; shadow mode is the default of the example configuration (`lookerCoreAdmin.shadowMode: true`) and a skipped write is logged and audited as `shadow_skip`. | Operator, session of 2026-12-06 (SUITE.md §5) | in force |
| 2026-12-06 | `platform.targets` | Backstage 1.57.4, Node 24 or 26 (`engines` in `package.json`), New Backend System only, new frontend system plus a legacy export, PostgreSQL 16 for runtime and tests (never SQLite). | Operator, session of 2026-12-06 (SUITE.md §3) | in force |
| 2026-12-06 | `repo.genericity` | No company-specific value in the repository: no company, person, domain (except `example.com` / `.test` placeholders in tests and docs), project id, instance URL, cost centre or group address; every such value is configuration overridden by the adopter's YAML. | Operator, session of 2026-12-06 (common brief, hard rules); ADR 0004 | in force |

## Proposed, awaiting the operator

Deviations from the spec that an agent proposes (each with its ADR and a `status: needs-decision` issue). They do not
bind until the operator accepts them; the accepted one moves to the table above as `in force`. Kept outside the
table because `.harness/scripts/decisions-check.py` knows no `proposed` status.

- 2026-12-06 · `spec.suite-alignment` · Follow SUITE.md where the spec differs: `shadowMode` (with `dryRun` as a
  deprecated alias), PostgreSQL 16 only, `simulated` provider modes, `looker_audit_log` with the suite columns,
  adopter kit under `templates/`; [ADR 0003](adr/0003-spec-alignment-with-the-suite.md), issue #29. Source: Agent proposal,
  2026-12-06. Status: proposed.
- 2026-12-06 · `tiers.official` · Default tiers are the three official Looker (Google Cloud core) user types
  (`developer`, `standard`, `viewer`); `conversational_analytics` is an optional adopter tier mapped to a licence
  tier, since it is not a Looker user type; [ADR 0002](adr/0002-looker-and-google-data-access.md), issue #30. Source: Agent
  proposal, 2026-12-06. Status: proposed.
- 2026-12-06 · `mode.proxy` · `proxy` mode stays an option, refused at start until its lot ships; `native` first;
  [ADR 0005](adr/0005-proxy-mode-external-control-plane.md), issue #34. Source: Agent proposal, 2026-12-06. Status: proposed.
