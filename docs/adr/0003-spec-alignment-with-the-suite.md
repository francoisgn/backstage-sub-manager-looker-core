# 0003 — Specification aligned with the suite: shadow mode, PostgreSQL 16, `/v1`, simulators, licence tiers

**Status:** Accepted — 2026-12-06 (operator, session of 2026-12-06; `docs/DECISIONS.md` › `spec.suite-alignment`,
issue #29); `dryRun` stays a deprecated alias of `shadowMode`

## Context

The specification (`docs/spec/looker-core-admin-spec.md`) predates the suite contract (SUITE.md, accepted
2026-12-06). Where they differ, SUITE.md wins (common brief), but every difference is recorded here, never silent.

## Decision

| Topic | Spec | Here | Why |
|---|---|---|---|
| Safe rollout key | `dryRun: true` (global and per environment) | `shadowMode: true` (global and per environment); `dryRun` read as a deprecated alias; both set and different = configuration error; audit rows keep a `dry_run` column (SUITE.md §5) and skipped writes are audited `shadow_skip` | SUITE.md §5 names the convention shadow mode across the suite |
| Test database | "Supertest + SQLite/PostgreSQL" | PostgreSQL 16 only (`TestDatabases` of `@backstage/backend-test-utils`, local cluster or CI service container) | SUITE.md §3: SQLite is never a target |
| REST base | `/api/looker-core-admin/v1` | same; errors `{ error: { code, message, details? } }`; `GET /v1/health` public | SUITE.md §5 |
| Provider modes | `mock` | `simulated` (deterministic fixtures), `mock` accepted as alias | SUITE.md §5 vocabulary |
| Directory | `catalog` or `mock` | `catalog`, `gcp-core` (its `DirectoryProvider`), `simulated` | SUITE.md §4 |
| Cloud Identity client, notifications, advisory lock, CSV | in the plugin | from `gcp-core` | SUITE.md §4 (D2) |
| Audit table | `audit_log` (`actor_email`, `group_id`…) | `looker_audit_log` with the suite columns (`id, occurred_at, actor, action, target, reason, ticket_ref, dry_run, details_json`) plus `group_id` | SUITE.md §5 (prefixed, append-only) |
| Jobs | scheduler | scheduler + advisory lock + `job_runs` table + "Run now" (`POST /v1/admin/sync`) | SUITE.md §5 |
| Tiers | `developer`, `standard`, `viewer`, `conversational_analytics` | the three official user types by default; other tier ids allowed with a `licenceTier` mapping for cost and caps | ADR 0002 fact 1: Conversational Analytics is not a Looker user type |
| Examples | `examples/app-config.example.yaml`, `examples/catalog-entities.example.yaml` | `templates/app-config.example.yaml`, `templates/catalog-entities.example.yaml` | SUITE.md §6 puts the adopter kit in `templates/` |
| Scaffolder module directory | `scaffolder-backend-module-looker-core` | `scaffolder-backend-module-looker-core-admin` | SUITE.md §2 package naming (ADR 0001) |
| Scaffolder templates | `templates/looker-*/template.yaml` | same three, under `templates/scaffolder/` | keeps them apart from the configuration and IaC templates |
| Seat-count states | `pending_approval`, `queued`, … | same names | no change |

## Consequences

- A configuration written from the spec (`dryRun`, `mock`) keeps working.
- The `conversational_analytics` tier of the spec still works when an adopter declares it, with a licence mapping;
  its default unit cost is not shipped. The operator decides whether it stays in the example (issue).
