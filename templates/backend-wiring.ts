// Backend wiring of looker-core-admin (New Backend System only, ADR 0001). Copy into packages/backend/src/index.ts.
import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();
// ... your existing features
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(import('@backstage/plugin-permission-backend'));
// The plugin (REST /api/looker-core-admin/v1, store, jobs). It needs the catalog backend (user e-mails) and uses the
// shared gcp-core service (one instance per backend, configured under gcpCore.*; simulated when unconfigured):
backend.add(import('@gcp-backstage/backstage-plugin-looker-core-admin-backend'));
// The Scaffolder actions looker-core:access:request, looker-core:access:replace-user, looker-core:team:onboard:
backend.add(
  import('@gcp-backstage/backstage-plugin-scaffolder-backend-module-looker-core-admin'),
);
backend.start();
