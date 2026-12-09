# Engineering Brief — Open-Source Backstage Plugin: Looker Core License & Access Admin

> **Target License:** Apache-2.0  
> **Suggested Repository / Package Name:** `backstage-plugin-looker-core-admin`  
> **Target Platform:** Backstage (New Backend System + React Frontend + Backstage Scaffolder + Software Catalog + Permission Framework)  
> **Scope:** Organization-agnostic, open-source self-service governance, license/seat reporting, group-based access provisioning, and lifecycle automation for **Looker (Google Cloud Core)**.

---

## 1. Mission & Problem Statement

Organizations operating a centralized **Looker (Google Cloud Core)** instance (or `dev` / `staging` / `prod` instances) face recurring operational and FinOps bottlenecks when access and licenses are managed through manual IT tickets:

1. **Ticket bottlenecks & slow onboarding:** Every access request, role upgrade, or user replacement requires manual handoffs between requesters, business approvers, cloud platform operators (Google Groups / GCP IAM), and Looker Admins.
2. **License cost opacity:** Looker Core seat tiers (`Developer`, `Standard`/`User`, `Viewer`, `Conversational Analytics`) carry significantly different unit costs, yet GCP exposes no native per-team seat quota or chargeback breakdown.
3. **Access drift & over-provisioning:** Direct user-level IAM bindings (`roles/looker.instanceUser`) or manual Looker role assignments bypass group-based governance, while departed or inactive users retain paid seats indefinitely.
4. **Lack of developer self-service:** Teams have no single place inside their Internal Developer Portal (IDP) to see who holds what license in their domain, request access, swap seats, or track approval/waitlist status.

### Goal
Build a **production-grade, open-source Backstage plugin suite** that turns Looker Core license and access management into an automated, auditable, group-driven **Internal Developer Portal** capability — combining:
- **Backstage Scaffolder** workflows for self-service requests, atomic user replacements, and team onboarding.
- **Cloud Identity Google Groups** as the single access control plane (`L0 -> L1` group mirroring into Looker).
- **Looker API 4.0 (Read-Only)** from Day 1 for live seat inventory, drift detection, and `system__activity` usage/inactivity telemetry.
- **FinOps & Usage Reporting** at both global admin level and per **Software Catalog entity** (`Domain` / `Group` / `System`).
- **Automated Lifecycle Hygiene** with notice-before-reclaim for inactive seats and automatic cleanup on user offboarding.

---

## 2. Target Architecture

### 2.1. Backstage Monorepo Package Layout

Use the **Backstage New Backend System** (`createBackendPlugin`, `createBackendModule`) and standard workspace layout:

```text
backstage-plugin-looker-core-admin/
├── plugins/
│   ├── looker-core-admin/                       # Frontend plugin (global page, approvals, FinOps dashboard, Catalog Entity tab)
│   ├── looker-core-admin-backend/               # Backend plugin (REST API, PG store, Cloud Identity & Looker API 4.0 clients, schedulers)
│   ├── scaffolder-backend-module-looker-core/   # Custom Scaffolder actions (request, approve, replace-user, onboard-team)
│   └── looker-core-admin-common/                # Shared TS types, OpenAPI contracts, Backstage Permission definitions
├── templates/                                   # Ready-to-register Backstage Scaffolder YAML templates
│   ├── looker-request-access/template.yaml
│   ├── looker-replace-user/template.yaml
│   └── looker-onboard-team/template.yaml
├── examples/
│   ├── app-config.example.yaml                  # Complete annotated configuration
│   └── catalog-entities.example.yaml            # Sample Domain / Group / Resource entities with Looker annotations
├── docs/                                        # Architecture, setup, IAM prerequisites, runbook
├── LICENSE                                      # Apache-2.0
└── README.md
```

### 2.2. System Architecture Diagram

```mermaid
flowchart LR
    User[Developer / Team Manager / Approver] --> UI[Backstage Frontend<br/>/looker-core + Entity Tab + Scaffolder]
    UI -->|REST /api/looker-core-admin/v1| Backend[Backstage Backend Plugin<br/>looker-core-admin-backend]
    UI -->|Scaffolder Actions| Scaf[scaffolder-backend-module-looker-core]
    Scaf --> Backend

    Backend --> DB[(PostgreSQL<br/>Backstage Plugin DB)]
    Backend -->|Check Catalog Users & Groups| Cat[Backstage Software Catalog]
    Backend -->|Write: Add/Remove Members| CI[Cloud Identity Groups API<br/>Role-Scoped Google Groups]
    CI -->|IAM roles/looker.instanceUser<br/>+ IdP Group Mirroring| LC[Looker Core Instance<br/>looker.example.com]

    Sched[Backstage Scheduler] --> Sync[Task: looker-sync 3h]
    Sched --> Act[Task: looker-activity daily]

    Sync --> Backend
    Sync -->|Read members| CI
    Sync -->|Read users/groups/roles| LAPI[Looker API 4.0<br/>Read-Only API3 Service User]
    Sync -->|Check GCP IAM drift optional| IAM[GCP Resource Manager API<br/>Read-Only]

    Act --> Backend
    Act -->|Query system__activity<br/>last_login & last_query| LAPI
    Act -->|Reclaim idle / departed| CI
    Act -->|Warnings & Decisions| Notif[Notification Provider<br/>SMTP / Backstage Notifications / Webhook]
```

### 2.3. Pluggable Backend Mode (Optional External Control Plane)
Design the frontend and Scaffolder module strictly against a **versioned JSON REST contract (`/api/looker-core-admin/v1/...`)**.
- **Default mode (`native`):** `looker-core-admin-backend` executes all logic, DB persistence, Cloud Identity writes, and Looker API 4.0 polling directly inside Backstage.
- **Optional mode (`proxy`):** Organizations that already run a standalone Go/HTTP license service can configure a base URL + OIDC/IAP token forwarding so the Backstage frontend & Scaffolder talk to the external API with zero frontend changes.

---

## 3. Core Governance Model (Design Principles)

1. **Google Groups as the Sole Access Control Plane (`L0 -> L1`):**
   - Looker is **not** the source of truth for user access.
   - Every Looker role tier (`developer`, `standard`, `viewer`, `conversational_analytics`) maps to a dedicated **Cloud Identity Google Group** per domain/team and environment.
   - Each managed Google Group holds `roles/looker.instanceUser` on the Looker GCP project and is mirrored into Looker Groups (`IdP-driven`).
   - **Zero direct user IAM bindings** and **zero manual Looker role assignments**: any deviation found during sync is flagged as **Drift**.
2. **Least-Privilege Role Tiers & Cost Awareness:**
   - Configurable tiers in `app-config.yaml` with optional unit cost (for FinOps chargeback estimation) and per-tier approval policy:
     - `developer`: LookML modeling, views, Explores, dashboards (highest cost; strict quota & approval).
     - `standard` (Explorer/User): self-service Explores & interactive dashboards.
     - `viewer`: dashboard consumption & filtering only.
     - `conversational_analytics`: natural-language analytics / AI chat only.
3. **Approval & Pre-Approval Policy Engine:**
   - Domains or Catalog Groups marked `preApproved: true` (e.g., core analytics teams) can be auto-approved (or fast-tracked to their local Group Manager) for lower tiers, while `developer` or non-pre-approved teams route to a configured **Business Approver** (e.g., BI Platform Owner).
   - Every decision records `actor`, `approver`, `timestamp`, and `justification` in an immutable audit log.
4. **Seat Caps & Deterministic FIFO Waitlist Queue:**
   - Each managed group and/or global tier supports an optional `seatCap`.
   - When the cap is reached, approved requests enter a **FIFO waitlist** with visible queue position instead of being rejected.
   - When a seat is freed (via manual revocation, user departure, or inactivity reclamation), the next queued request is automatically promoted and provisioned.
5. **Safe Rollout (`dryRun: true` by Default):**
   - All mutating operations (Cloud Identity member add/remove, automated reclamation) support a global and per-environment `dryRun` flag so operators can run in **read-only shadow mode** first to validate seat counts, drift reports, and idle lists before enabling live writes.

---

## 4. Functional Specifications

### 4.1. Backstage Scaffolder Templates & Custom Actions

Implement `plugins/scaffolder-backend-module-looker-core` exposing reusable custom actions:
- `looker-core:access:request` — validates user & group, evaluates policy/quota, creates request (auto-provisions if pre-approved & seat available, queues if full, or triggers approval workflow).
- `looker-core:access:replace-user` — atomic swap (`outgoingUserEmail` -> `incomingUserEmail`) inside the same managed Google Group without losing seat allocation or dropping to waitlist.
- `looker-core:team:onboard` — registers a new domain/team's role-scoped Google Groups in the plugin registry (and optionally opens a GitOps PR / catalog entity patch to declare `catalog-info.yaml` annotations).

Ship 3 ready-to-use Scaffolder templates under `templates/`:
1. **Request Looker Core Access**: pick Environment (`dev`/`staging`/`prod`), Domain/Team (EntityPicker), Role Tier, and Business Justification.
2. **Replace Looker Core User**: pick Managed Group, Outgoing User, Incoming User, Reason.
3. **Onboard Team to Looker Core**: register domain, Group Manager, role groups, and initial seat caps.

### 4.2. Looker API 4.0 Read-Only Telemetry (`looker-core-admin-backend`)

Integrate Looker API 4.0 from Day 1 using a dedicated **read-only API3 service user** (`see_users`, `see_system_activity`, `access_data` on `system__activity` only):
- **OAuth2 API3 token exchange** (`POST /api/4.0/login`) with in-memory token caching and automatic refresh; credentials loaded from Backstage secret config / environment variables, never logged.
- **Inventory endpoints:** `GET /api/4.0/users`, `GET /api/4.0/groups`, `GET /api/4.0/roles` to map each user to their Looker user ID and effective license tier (`Developer` / `Standard` / `Viewer`).
- **Usage & Inactivity Telemetry:** Query `system__activity` (`user_facts` / `history` Explore via `POST /api/4.0/queries/run/json`) to retrieve `last_login_at`, `last_query_at`, and 30d/90d query count per user.

### 4.3. Scheduled Lifecycle Jobs (Backstage `coreServices.scheduler`)

1. **`looker-sync` (default: every 3 hours):**
   - Pulls current members of every managed Google Group via Cloud Identity Groups API.
   - Pulls live Looker users, groups, and effective roles via Looker API 4.0.
   - Optionally inspects GCP project IAM (`roles/looker.instanceUser`) to detect direct nominative bindings.
   - Cross-checks active user status against the **Backstage Software Catalog** (`kind: User`) or a pluggable `DirectoryProvider` interface to detect departed employees.
   - Updates `memberships`, records **Drift Findings** (e.g., paid Looker user not backed by any managed group; group member who never logged in; direct GCP IAM binding), and triggers offboarding cleanup (subject to `dryRun`).
2. **`looker-activity` (default: daily):**
   - Computes `idle_days` per active seat from `max(last_login_at, last_query_at)` with a configurable **post-provisioning grace period** (e.g., `14` days so newly onboarded users are never warned prematurely).
   - **Notice-before-reclaim workflow** (configurable per role tier — e.g., stricter for `developer` than `viewer`):
     - `D+30` idle: first reminder notification to user.
     - `D+45` idle: final warning notification to user + domain Group Manager.
     - `D+60` idle (or `0` days on employee departure): remove user from managed Google Group (when `dryRun: false`), log to `audit_log`, notify user & manager, and promote next waitlisted request.
   - **Idempotency:** Track `warn_30_sent_at` and `warn_45_sent_at` so notifications are never duplicated across retries.

### 4.4. Frontend Views (`plugins/looker-core-admin`)

Built with Backstage UI / MUI components, gated by the **Backstage Permission Framework**:

1. **Self-Service Overview (`/looker-core`):**
   - User's active Looker Core roles, environments, direct login links, last activity, and pending/waitlisted requests (with queue position).
   - Quick-launch buttons to the Scaffolder templates (*Request Access*, *Replace User*).
2. **Approvals Queue (`/looker-core/approvals`):**
   - Dedicated view for Business Approvers and Group Managers: filterable pending requests, requester metadata, current domain seat usage vs cap, and 1-click **Approve** / **Reject (with mandatory reason)**.
3. **Admin & FinOps Reporting Dashboard (`/looker-core/admin`):**
   - **KPI cards:** Total active seats by tier (`Developer`, `Standard`, `Viewer`, `CA Analytics`) vs configured caps, utilization %, estimated monthly/annual license cost, pending approvals, waitlist depth, drift count, and idle seats (`>30d` / `>60d`).
   - **Domain / Entity Breakdown Table:** Seats per tier, active vs idle ratio, estimated chargeback per domain/cost-center, with **CSV & JSON export**.
   - **Drift & Hygiene Tab:** Unmanaged Looker users, direct GCP IAM bindings, departed users, and dry-run reclamation preview.
   - **Immutable Audit Log Tab:** Searchable by actor, target user, action, group, and date range.
4. **Software Catalog Entity Tab (`EntityLookerCoreCard` / `EntityLookerCoreContent`):**
   - Mountable on `Group`, `Domain`, or `System` entities annotated with `looker-core.io/managed-groups` or `looker-core.io/domain`.
   - Shows that team's Looker seats, usage/inactivity health, estimated cost, and a direct *Replace User* action for the team's Group Manager.

---

## 5. Data Model & REST API Contract

### 5.1. PostgreSQL Tables (Knex Migrations)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `managed_groups` | Registry of role-scoped Google Groups | `id`, `env`, `domain`, `cost_center`, `catalog_entity_ref`, `role_tier`, `group_email`, `cloud_identity_id`, `manager_email`, `pre_approved`, `seat_cap`, `active` |
| `access_requests` | Lifecycle of grant / replace / revoke requests | `id`, `request_type` (`grant\|replace\|revoke`), `requester_email`, `target_email`, `replaced_email`, `group_id`, `justification`, `status` (`pending_approval\|queued\|approved\|rejected\|provisioned\|revoked\|failed`; `failed`: the Cloud Identity write was refused for good, operator decisions of 2026-12-07 and 2026-12-09; a failed grant or replacement releases its reserved seat, a failed revoke releases its seat too and the queue is promoted in the same transaction, although the account may still be in the group until removed by hand), `approver_email`, `decision_reason`, `queue_position`, `created_at`, `decided_at`, `provisioned_at` |
| `memberships` | Reconciled state (Group + Looker API + Telemetry) | `id`, `user_email`, `group_id`, `looker_user_id`, `looker_roles_json`, `effective_tier`, `source` (`portal\|drift`), `provisioned_at`, `last_login_at`, `last_query_at`, `queries_30d`, `idle_days`, `warn_30_sent_at`, `warn_45_sent_at`, `status` (`active\|idle_warned\|departed\|reclaimed`) |
| `drift_findings` | Detected governance anomalies | `id`, `env`, `finding_type` (`unmanaged_looker_user\|direct_iam_binding\|orphaned_group_member`), `subject_email`, `details_json`, `first_seen_at`, `last_seen_at`, `resolved_at` |
| `audit_log` | Append-only immutable event trail | `id`, `occurred_at`, `actor_email`, `action`, `target_email`, `group_id`, `dry_run`, `details_json` |

### 5.2. Versioned JSON REST API (`/api/looker-core-admin/v1`)

| Method & Path | Permission | Purpose |
| :--- | :--- | :--- |
| `GET /health` | public | Liveness / readiness check |
| `GET /me` | authenticated | Current user's memberships, requests, and queue positions |
| `GET /groups` | authenticated | List managed groups (filter by `env`, `domain`, `catalogEntityRef`) |
| `POST /requests` | `looker.request.create` | Submit access grant or user replacement request |
| `GET /requests` | `looker.request.read` | List requests (scoped to user, managed domain, or all for admins) |
| `POST /requests/:id/approve` | `looker.request.approve` | Approve request (provisions immediately or enqueues if cap reached) |
| `POST /requests/:id/reject` | `looker.request.approve` | Reject request with mandatory reason |
| `POST /replacements` | `looker.user.replace` | Atomic swap of outgoing user -> incoming user in a managed group |
| `GET /reporting/summary` | `looker.reporting.read` | Seat usage by tier, domain, cost-center, idle counts, estimated cost |
| `GET /reporting/export.csv` | `looker.reporting.read` | Downloadable FinOps / compliance CSV report |
| `GET /drift` | `looker.admin.read` | List active drift findings |
| `GET /audit` | `looker.admin.read` | Paginated immutable audit log |
| `POST /admin/sync` | `looker.admin.manage` | Trigger on-demand reconciliation run |

---

## 6. Configuration Schema (`app-config.yaml`)

```yaml
lookerCoreAdmin:
  mode: native # 'native' | 'proxy'
  dryRun: true # Safe shadow mode by default; set false to enable live Cloud Identity writes
  environments:
    - id: dev
      name: Looker Core Dev
      gcpProjectId: acme-looker-core-dev
      lookerBaseUrl: https://looker-dev.example.com
      lookerApi:
        clientId: ${LOOKER_DEV_API_CLIENT_ID}
        clientSecret: ${LOOKER_DEV_API_CLIENT_SECRET}
    - id: prod
      name: Looker Core Prod
      gcpProjectId: acme-looker-core-prod
      lookerBaseUrl: https://looker.example.com
      lookerApi:
        clientId: ${LOOKER_PROD_API_CLIENT_ID}
        clientSecret: ${LOOKER_PROD_API_CLIENT_SECRET}

  tiers:
    developer:
      displayName: Looker Developer
      monthlyUnitCost: 125
      globalSeatCap: 50
      requireApproval: true
      inactivityPolicy:
        graceDays: 14
        warn1Days: 30
        warn2Days: 45
        reclaimDays: 60
    standard:
      displayName: Looker Standard User
      monthlyUnitCost: 60
      globalSeatCap: 150
      requireApproval: false
      inactivityPolicy:
        graceDays: 14
        warn1Days: 30
        warn2Days: 45
        reclaimDays: 60
    viewer:
      displayName: Looker Viewer
      monthlyUnitCost: 30
      globalSeatCap: 500
      requireApproval: false
      inactivityPolicy:
        graceDays: 14
        warn1Days: 45
        warn2Days: 60
        reclaimDays: 90
    conversational_analytics:
      displayName: Conversational Analytics
      monthlyUnitCost: 20
      globalSeatCap: 300
      requireApproval: false

  governance:
    defaultApprovers:
      - bi-platform-owner@example.com
    preApprovedDomains:
      - platform-analytics
      - retail
    managedGroups:
      - env: prod
        domain: finance
        costCenter: CC-FIN-001
        catalogEntityRef: group:default/finance-bi
        roleTier: developer
        groupEmail: looker-finance-developers@example.com
        managerEmail: finance-bi-lead@example.com
        seatCap: 15
      - env: prod
        domain: retail
        costCenter: CC-RET-002
        catalogEntityRef: group:default/retail-analytics
        roleTier: viewer
        groupEmail: looker-retail-viewers@example.com
        managerEmail: retail-bi-lead@example.com
        preApproved: true
        seatCap: 100

  schedule:
    syncCron: '0 */3 * * *'
    activityCron: '0 6 * * *'

  providers:
    cloudIdentity:
      mode: google # 'google' | 'mock'
    lookerApi:
      mode: live # 'live' | 'mock'
    directory:
      mode: catalog # 'catalog' | 'mock' (extensible to external HR/LDAP/SCIM)
```

---

## 7. Security, Testing & Local Developer Experience

### 7.1. Security & Privacy Requirements
- **Zero secrets in Git or logs:** Never log bearer tokens, Looker API3 secrets, or Google credentials. Use Backstage config secret redaction (`visibility: secret`).
- **Backstage Permission Framework:** Enforce fine-grained authorization (`looker.request.create`, `looker.request.approve`, `looker.user.replace`, `looker.reporting.read`, `looker.admin.read`, `looker.admin.manage`) — never rely on frontend hiding alone.
- **Least-privilege external credentials:**
  - Cloud Identity SA scoped strictly as Group Manager on the configured managed groups (never domain-wide super admin).
  - Looker API3 user scoped strictly read-only (`see_users`, `see_system_activity`, `access_data` on `system__activity`).
- **Input validation & auditability:** Validate all emails, group IDs, and state transitions with Zod/JSON Schema; write an immutable `audit_log` row for every state change (including dry-run simulations).

### 7.2. Zero-Cloud Local Development & Testing
- Provide **in-memory / fixture mock implementations** (`providers.*.mode: mock`) for:
  - Cloud Identity Groups API
  - Looker API 4.0 (including realistic `system__activity` login/query fixtures and intentional drift users)
  - Directory / Employee offboarding status
- Running `yarn start` in the example Backstage app must launch a **fully interactive demo** (with pre-seeded domains, seats, idle users, drift findings, pending approvals, and working Scaffolder templates) without needing any GCP project or Looker instance.
- **Automated Test Suite:**
  - Unit tests for policy evaluation (pre-approved vs approval required), FIFO queue ordering & promotion, atomic user replacement, grace period & idempotent inactivity notifications, and drift detection.
  - Backend HTTP API integration tests (Supertest + SQLite/PostgreSQL).
  - Scaffolder action tests.
  - Frontend React Testing Library tests for Self-Service, Approvals, FinOps Dashboard, and Entity Tab.

---

## 8. Phased Implementation Plan for the Agent

1. **Phase 1 — Scaffold & Common Contracts:** Initialize Backstage plugin workspace (`common`, `backend`, `frontend`, `scaffolder-module`), OpenAPI spec, config schema validation, and Permission definitions.
2. **Phase 2 — Backend Core & Mock Providers:** Implement PostgreSQL Knex migrations, `CloudIdentityProvider` (live + mock), `LookerApiClient` (API 4.0 live + mock), `DirectoryProvider` (Catalog + mock), and core service (request, approval, FIFO queue, atomic replace, audit log).
3. **Phase 3 — Scheduled Jobs:** Implement `looker-sync` (reconciliation + drift detection + departure check) and `looker-activity` (inactivity warnings + dry-run/live reclamation + waitlist promotion) with notification templates.
4. **Phase 4 — Scaffolder Module & Templates:** Build custom Scaffolder actions and the 3 YAML templates (`request-access`, `replace-user`, `onboard-team`).
5. **Phase 5 — Frontend UI & Catalog Integration:** Build `/looker-core`, `/looker-core/approvals`, `/looker-core/admin` (FinOps reporting + CSV export + drift + audit), and the Software Catalog `EntityLookerCoreContent` tab.
6. **Phase 6 — Polish & Open-Source Packaging:** Complete `README.md`, architecture Mermaid diagrams, GCP IAM & Looker API3 setup guide, `examples/app-config.example.yaml`, CI workflow (lint, typecheck, test, build), and Apache-2.0 license headers.
