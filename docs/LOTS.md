# Lot plan

The plan: scope, dependencies and order of each lot. One lot = one milestone = one `type: epic` issue, with
sub-issues for the tasks. This file changes only when the plan changes, **never to record progress**: progress lives
in the issues and in the README progress block (`.harness/docs/METHODOLOGY.md` §5). Decisions behind the plan:
[`docs/adr/`](adr/README.md). Intent: [`docs/spec/looker-core-admin-spec.md`](spec/looker-core-admin-spec.md); its
phases 1 to 6 are grouped into four milestones (SUITE.md §10).

## Milestones

| Lot | Milestone | Outcome | Spec phases | Epic |
|---|---|---|---|---|
| LOT-001 | **M1 Contracts and pure engines** | Configuration schema and reader (Zod), REST payload contracts, permissions, and every business rule as a pure, table-tested engine: licence tier classification, approval policy, seat caps and FIFO waitlist with promotion, atomic replacement, inactivity schedule (grace, idempotent warnings, reclaim), drift detection, cost estimation | 1, engines of 2 | #1 |
| LOT-002 | **M2 Backend core and simulators** | Knex migrations on PostgreSQL 16, store, Looker API 4.0 client (login, users, groups, roles, `system__activity`) with a realistic simulator, Cloud Identity and directory through `gcp-core` (or local interfaces + simulators until it ships), request / approval / queue / replacement service with audit, REST `/v1` with permissions | 2 | #2 |
| LOT-003 | **M3 Lifecycle jobs and Scaffolder** | `looker-sync` and `looker-activity` jobs (scheduler, advisory lock, `job_runs`, Run now), notifications, reclamation in shadow mode, the three Scaffolder actions and templates | 3, 4 | #3 |
| LOT-004 | **M4 Frontend, catalog and release kit** | Self-service, approvals, admin and FinOps pages (CSV export, drift, audit), catalog entity card and tab, dev app with zero cloud, `HOW_TO_INTEGRATE.md` hardened, templates verified | 5, 6 | #4 |

## Dependency graph

```text
gcp-core M1 (contracts + simulators) ─────────────┐
                                                   ▼
LOT-001 (pure, no dependency) ──► LOT-002 ──► LOT-003 ──► LOT-004
```

LOT-001 needs nothing from `gcp-core`. LOT-002 codes against `gcp-core` interfaces when they exist, else against local
interfaces of the same shape (ADR 0001), replaced by a dependency bump.
