# 0001 — Architecture and package layout: four packages, New Backend System, gcp-core as a service

**Status:** Accepted — 2026-12-06 (operator decisions D2, D4, D5 of the suite, SUITE.md §2–§4)

## Context

The product governs Looker (Google Cloud core) access and licences from Backstage (spec §1–§2). It is open source
(Apache-2.0), generic, and must be installable by a coding agent in any company. It is one plugin of the GCP plugin suite
for Backstage, whose contract ([SUITE.md](https://github.com/gcp-backstage-plugins/backstage-gcp-core/blob/claude/idp-backstage-migration-vguvf7/docs/suite/SUITE.md))
fixes the npm scope, the package suffixes, the platform targets and the shared foundation `gcp-core`.

Facts that constrain the layout (read 2026-12-06):

- Backend plugins and modules are created with `createBackendPlugin` / `createBackendModule` from
  `@backstage/backend-plugin-api`
  ([Building backend plugins and modules](https://backstage.io/docs/backend-system/building-plugins-and-modules/index)).
- Extension points of a plugin are only accessible to modules of that same plugin
  ([Extension points](https://backstage.io/docs/backend-system/architecture/extension-points)). Scaffolder actions are
  registered through `scaffolderActionsExtensionPoint` of `@backstage/plugin-scaffolder-node`, in a module whose
  `pluginId` is `scaffolder`
  ([Writing custom actions](https://backstage.io/docs/features/software-templates/writing-custom-actions)). So the
  actions cannot live in the `looker-core-admin` backend plugin.
- Package roles of the Backstage CLI: `frontend-plugin`, `backend-plugin`, `common-library`, `backend-plugin-module`
  ([Build system](https://backstage.io/docs/tooling/cli/build-system)); package metadata `backstage.role`,
  `backstage.pluginId`, `backstage.pluginPackages`
  ([Package metadata](https://backstage.io/docs/tooling/package-metadata)).
- A plugin cannot call another plugin's extension points, so `gcp-core` is a service (`gcpCoreServiceRef`) plus
  libraries (SUITE.md §4, D2).

## Options

1. One backend package with everything (actions included): impossible, see the extension-point rule.
2. **Four packages** as the spec §2.1 lists: frontend, backend, common, Scaffolder module.
3. Four packages plus a `-node` library for extension points: no extension point is needed yet (YAGNI); added later
   if adopters need module-level variation.

## Decision

Option 2. The packages, with the suite names (SUITE.md §2):

| Directory | Package | Role |
|---|---|---|
| `plugins/looker-core-admin` | `@gcp-backstage/backstage-plugin-looker-core-admin` | `frontend-plugin` (new frontend system, plus a legacy `createPlugin` export from the same components) |
| `plugins/looker-core-admin-backend` | `@gcp-backstage/backstage-plugin-looker-core-admin-backend` | `backend-plugin`: REST `/api/looker-core-admin/v1`, Knex migrations, Looker API 4.0 client, jobs |
| `plugins/looker-core-admin-common` | `@gcp-backstage/backstage-plugin-looker-core-admin-common` | `common-library`: Zod contracts, permissions, pure engines |
| `plugins/scaffolder-backend-module-looker-core-admin` | `@gcp-backstage/backstage-plugin-scaffolder-backend-module-looker-core-admin` | `backend-plugin-module` of `scaffolder` |

The spec names the module directory `scaffolder-backend-module-looker-core`; the suite rule
`@gcp-backstage/backstage-plugin-scaffolder-backend-module-<id>` with id `looker-core-admin` wins, and the directory
follows the package name. The action ids keep the spec's `looker-core:` prefix.

Import boundaries (lint, `scripts/eslint-import-boundary.cjs`): `-common` imports no backend, frontend or Node-only
package; the frontend never imports a backend package; backend packages never import frontend packages.

Shared capabilities come from `gcp-core` (Cloud Identity groups client, directory provider, notifications, shadow
write boundary, advisory lock, CSV, React kit), consumed as a Yarn git dependency pinned to a commit until npm
publication (D5). Plugin-specific clients stay here: Looker API 4.0. Until `gcp-core` ships its M1, the backend codes
against local interfaces with the same shape and simulators; the switch is a dependency bump.

## Consequences

- The Scaffolder actions call the backend through the REST contract (they hold no business logic), so the optional
  `proxy` mode (ADR 0005) needs no change in the actions.
- The pure engines live in `-common` and are unit-tested without any I/O; the frontend can reuse them for previews.
- A rename of the scope before the first publication is a search and replace (D4).
