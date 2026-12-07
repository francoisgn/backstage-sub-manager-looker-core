# backstage-looker-core-admin

![Looker Core admin, open-source plug-in for Backstage: self-service access, seat tiers and FinOps for Looker (Google Cloud core)](docs/assets/banner.png)

[![CI](https://github.com/gcp-backstage-plugins/backstage-looker-core-admin/actions/workflows/ci.yml/badge.svg)](https://github.com/gcp-backstage-plugins/backstage-looker-core-admin/actions/workflows/ci.yml)
![Backstage](https://img.shields.io/badge/Backstage-1.57.4-9BF0E1?logo=backstage&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-plugin_code-3178C6?logo=typescript&logoColor=white)
![Looker (Google Cloud core)](https://img.shields.io/badge/Looker-Google_Cloud_core-4285F4?logo=looker&logoColor=white)
![Status](https://img.shields.io/badge/status-pre--alpha-orange)
![AGENTS.md](https://img.shields.io/badge/AGENTS.md-any_agent-111111)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Contributions welcome](https://img.shields.io/badge/contributions-welcome-brightgreen)](CONTRIBUTING.md)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-francoisgn-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/francoisgn)

> **A Backstage plugin to govern Looker (Google Cloud core) access and licences.** Self-service requests through the
> Scaffolder, Google Groups as the only access control plane, seat caps with a fair waitlist, inactive seats
> reclaimed with notice, drift and FinOps reports per team.

**TL;DR**: Looker (Google Cloud core) seats are expensive and handed out through tickets; nobody knows who holds
which tier, idle seats stay paid for, and direct grants bypass governance. This plugin turns access into a
Backstage self-service: request, approve, swap a seat, see your team's seats and their cost, and let scheduled jobs
reclaim idle seats and flag drift, all through managed Google Groups and a **read-only** Looker API user. Writes
start in **shadow mode**. Status: **pre-alpha, scaffold only** (see [Progress](#progress)). Part of the
[GCP plugin suite for Backstage](https://github.com/gcp-backstage-plugins).

## What it changes, concretely

| Without it | With it |
|---|---|
| Every access request, upgrade or replacement is a ticket chain between requester, approver, cloud and Looker admins | **Scaffolder templates**: request access, replace a user, onboard a team; approvals in one queue |
| Seat tiers (Developer, Standard, Viewer) cost differently, with no per-team view | **FinOps dashboard**: seats per tier, domain and cost centre, estimated cost, CSV export |
| Direct user grants and manual Looker roles bypass governance | **Google Groups only** (mirrored into Looker groups) and **drift findings** for anything else |
| Departed or idle users keep paid seats | **Notice before reclaim**: reminders at configurable idle days, then removal (shadow mode first) |
| A full tier means "rejected, try later" | **Seat caps with a FIFO waitlist**: visible queue position, automatic promotion when a seat frees |
| Integrating a plugin is a week of reading | **Agent-ready**: [HOW_TO_INTEGRATE.md](HOW_TO_INTEGRATE.md), templates, least-privilege IAM |

## Architecture

![Planned architecture (nothing shipped yet): users reach the frontend plugin and the Scaffolder module, both calling the backend REST API v1, which stores state in PostgreSQL 16 and runs scheduled sync and activity jobs; pure engines in the common package decide policy, queue, inactivity, drift and cost; the gcp-core service writes Cloud Identity group memberships in shadow mode first; a read-only Looker API user reads users, groups, roles and system activity; managed groups hold roles/looker.instanceUser and are mirrored into Looker at sign-in](docs/diagrams/architecture.svg)

<!-- Source: docs/diagrams/architecture.json → `python3 .harness/scripts/diagrams-render.py` → .excalidraw (scene,
     editable on excalidraw.com) and .svg. Commit the three files together. Banner and social preview:
     docs/assets/*.html rendered to PNG with Playwright (1280×320 and 1280×640). -->

## Repository structure

`[x]` exists today, `[ ]` is planned: the code is built in lots ([docs/LOTS.md](docs/LOTS.md)).

```text
backstage-looker-core-admin/
├── README.md  HOW_TO_INTEGRATE.md          [x] this file, the integration playbook
├── AGENTS.md  CLAUDE.md                    [x] rules for coding agents
├── LICENSE  NOTICE                         [x] Apache-2.0
├── plugins/
│   ├── looker-core-admin/                  [x] frontend plugin (skeleton)
│   ├── looker-core-admin-backend/          [x] backend plugin (GET /v1/health, config schema)
│   ├── looker-core-admin-common/           [x] permissions; contracts and pure engines in LOT-001
│   └── scaffolder-backend-module-looker-core-admin/ [x] Scaffolder module (skeleton)
├── templates/                              [x] adopter kit: app-config, wiring, Terraform IAM, CI, Scaffolder templates
├── docs/
│   ├── spec/                               [x] the intent
│   ├── adr/  DECISIONS.md  LOTS.md         [x] decisions and plan
│   ├── iam-permissions.md                  [x] least privilege, Google Cloud and Looker
│   └── diagrams/                           [x] architecture diagram
└── .harness/  .claude/  scripts/  .github/ [x] Belayline harness, checks and CI
```

## Progress

<!-- Kept up to date by `/readme-update` at the end of each lot: one line per lot, state re-read from the issues. -->
<!-- harness:begin progress -->
| Lot | Scope | State | Issue / PR |
|---|---|---|---|
| LOT-001 | M1 Contracts and pure engines | ⚪ to do | #1 (#5–#13) |
| LOT-002 | M2 Backend core and simulators | ⚪ to do | #2 (#14–#19) |
| LOT-003 | M3 Lifecycle jobs and Scaffolder | ⚪ to do | #3 (#20–#23) |
| LOT-004 | M4 Frontend, catalog and release kit | ⚪ to do | #4 (#24–#28) |
<!-- harness:end progress -->

States: ⚪ to do · 🔵 in progress · 🟠 in review · 🔴 blocked · 🟢 shipped.

## Quick start

**Not yet released.** Nothing is published to npm. What you can do today (Node `^24.15.0 || ^26.13.0`; Yarn is the
release committed in `.yarn/releases`, so Corepack is not required):

```bash
git clone git@github.com:gcp-backstage-plugins/backstage-looker-core-admin.git
# or, over HTTPS: git clone https://github.com/gcp-backstage-plugins/backstage-looker-core-admin.git
cd backstage-looker-core-admin
yarn install --immutable && yarn tsc && yarn lint && yarn test && yarn build
bash scripts/local-check.sh        # the repository checks, the same as CI
```

No `yarn` command? Run the committed release through Node: `node .yarn/releases/yarn-4.13.0.cjs install --immutable`.

## Configuration

One root, `lookerCoreAdmin`, typed by [`config.d.ts`](plugins/looker-core-admin-backend/config.d.ts) and annotated
in [`templates/app-config.example.yaml`](templates/app-config.example.yaml): environments (one Looker instance
each), licence tiers with unit cost, caps and inactivity policy, managed groups, schedules, and providers
(`simulated` for a zero-cloud demo). `shadowMode: true` is the default. Permissions: [docs/iam-permissions.md](docs/iam-permissions.md).

## Part of the suite

This plugin belongs to the GCP plugin suite for Backstage; the shared conventions are in the suite contract
(see [AGENTS.md](AGENTS.md)). The sibling repositories, all under the `gcp-backstage-plugins` organization:

| Repository | What it is |
|---|---|
| [backstage-gcp-core](https://github.com/gcp-backstage-plugins/backstage-gcp-core) | gcp-core: shared foundation (auth, clients, directory, notifications, shadow writes, UI kit) |
| [backstage-gca-license-manager](https://github.com/gcp-backstage-plugins/backstage-gca-license-manager) | Gemini Code Assist licence manager |
| [backstage-looker-core-admin](https://github.com/gcp-backstage-plugins/backstage-looker-core-admin) | Looker Core admin (this repository) |
| [backstage-gcp-spend-protection](https://github.com/gcp-backstage-plugins/backstage-gcp-spend-protection) | Spend protection |
| [backstage-gcp-api-allowlist](https://github.com/gcp-backstage-plugins/backstage-gcp-api-allowlist) | API allowlist |
| [backstage-apigeeX-explorer](https://github.com/gcp-backstage-plugins/backstage-apigeeX-explorer) | Apigee X explorer |

## For coding agents

If you are an agent in **your company's** Backstage repository, read [AGENTS.md](AGENTS.md) and follow
[HOW_TO_INTEGRATE.md](HOW_TO_INTEGRATE.md); report any missing hook **upstream first**. If you work **in this
repository**, [CONTRIBUTING.md](CONTRIBUTING.md) and the lots of [docs/LOTS.md](docs/LOTS.md) apply, with the
[Belayline](https://github.com/francoisgn/belayline-agentic-harness) method vendored in `.harness/`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): an issue first, upstream first for forks, a branch, `bash
scripts/local-check.sh`, a draft PR and a review by a model or person other than the author. Architecture decisions
are in [docs/adr/README.md](docs/adr/README.md). Security flaws go through [SECURITY.md](SECURITY.md), never a public
issue. Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[Apache License 2.0](LICENSE); see [NOTICE](NOTICE). The vendored harness in `.harness/` keeps its own MIT licence
([.harness/LICENSE](.harness/LICENSE)).
