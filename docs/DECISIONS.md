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
| 2026-12-07 | `merge.g2-conditions` | G2: a PR merges only when (1) the adversarial review verdict is APPROVED, (2) CI is green, (3) no review thread (CodeRabbit or human) is unresolved: each is fixed in the PR, or answered with a justification or a follow-up issue link, then resolved, and (4) the issues the PR closes (`Closes #n`) and the security issues are closed; other deferred findings stay open with a label and a link. | Operator, orchestrator session of 2026-12-07 | in force |
| 2026-12-07 | `looker.approved-grant-max-age` | An approved grant the directory never confirms is rejected by the system as `TARGET_UNCONFIRMED` after `lookerCoreAdmin.governance.approvedGrantMaxAge` (default 7 days, `0` = never), with an audit row, the seat freed and the head of the queue promoted; an admin route `POST /v1/requests/{id}/cancel` (`looker.admin.manage`, mandatory reason, audited) cancels one; an approved revoke on a group removed from configuration is audited and executed; issue #39 (to implement in a lot). | Operator, orchestrator session of 2026-12-07 (issue #39) | in force |
| 2026-12-07 | `demo.zero-cloud` | Option 1: the zero-cloud demo stops at `approved` and the documentation says so (shadow audit rows show what would be written); a `demo.simulatedWrites` key (refused in production) comes later in #28 only if the demo needs the full lifecycle; issue #28 (to implement in a lot). | Operator, orchestrator session of 2026-12-07 (issue #28) | in force |
| 2026-12-07 | `packages.scope` | npm scope `@gcp-backstage` (the suite's organization `gcp-backstage-plugins`), packages `@gcp-backstage/backstage-plugin-looker-core-admin`, its `-backend` and `-common` packages, and `@gcp-backstage/backstage-plugin-scaffolder-backend-module-looker-core-admin`; gcp-core is consumed as `@gcp-backstage/backstage-plugin-gcp-core-*`; replaces D4. | Operator, orchestrator session of 2026-12-07; ADR 0001 | in force |
| 2026-12-06 | `queue.order` | A freed seat goes to the request that entered the waitlist first (queue entry time, `queued_at`), not the oldest request; requests queued before the column existed keep their creation time as entry time; issue #38. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `deps.audit-resolutions` | G5: targeted root `resolutions` to the fixed versions of `tar`, `ws` (>= 8.23.0) and `websocket-driver` (>= 0.8.3, ^0.8.2 until 0.8.3 clears the 7-day age gate on 2026-12-08), identical in every repository of the suite and removed at the next Backstage bump; issue #36, suite issue gcp-backstage-plugins/backstage-gcp-core#26. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `looker.authentication` | Only Looker instances that sign in with Google OAuth are supported in v1: `environments[].authentication` must be `google-oauth`, any other method (Workforce Identity Federation, SAML/OIDC) is refused at start; nested groups are out of scope (only direct memberships are mirrored); issue #33. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `looker.activity-query` | The `system__activity` view and field names are a constant (`DEFAULT_ACTIVITY_QUERY`, the simulator's names) overridable by configuration (`providers.lookerApi.activityQuery`), required with a live Looker API; issue #32. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `looker.api-user` | The Looker API user is read-only; when it cannot read role permission sets, the configuration fallback `roleTierFallback` (role name -> licence tier) names the tier, raising and never lowering the tier the permissions give; issue #31. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `tiers.official` | Default tiers are the three official Looker (Google Cloud core) user types (`developer`, `standard`, `viewer`); Conversational Analytics is an optional adopter tier mapped to a licence tier; ADR 0002, issue #30. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `spec.suite-alignment` | ADR 0003 accepted: follow SUITE.md where the spec differs (`shadowMode` with `dryRun` kept as a deprecated alias, PostgreSQL 16 only, `simulated` provider modes, `looker_audit_log` with the suite columns, adopter kit under `templates/`); issue #29. | Operator, session of 2026-12-06 | in force |
| 2026-12-06 | `suite.core-shape` | D2: the shared foundation `gcp-core` is a service (`gcpCoreServiceRef`) plus libraries, not a plugin; Cloud Identity groups, directory, notifications, shadow write boundary, advisory lock, CSV and the React kit come from it; the Looker API 4.0 client stays in this repository. | Operator, session of 2026-12-06 (SUITE.md §4); ADR 0001 | in force |
| 2026-12-06 | `packages.scope` | D4: npm scope `@belayline`, packages `@belayline/backstage-plugin-looker-core-admin`, its `-backend` and `-common` packages, and `@belayline/backstage-plugin-scaffolder-backend-module-looker-core-admin`. | Operator, session of 2026-12-06 (SUITE.md §2); ADR 0001 | replaced by 2026-12-07 |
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

- 2026-12-06 · `mode.proxy` · `proxy` mode stays an option, refused at start until its lot ships; `native` first;
  [ADR 0005](adr/0005-proxy-mode-external-control-plane.md), issue #34. Source: Agent proposal, 2026-12-06. Status:
  proposed; on hold by the operator (session of 2026-12-06): the proxy mode stays refused.
- `spec.suite-alignment` (#29) and `tiers.official` (#30) were accepted by the operator on 2026-12-06 and moved to the
  table above.
