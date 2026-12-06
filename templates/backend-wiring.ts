// Backend wiring of looker-core-admin (New Backend System only, ADR 0001). Copy into packages/backend/src/index.ts.
import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();
// ... your existing features
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(import('@backstage/plugin-permission-backend'));
// The plugin (REST /api/looker-core-admin/v1, store, jobs):
backend.add(import('@belayline/backstage-plugin-looker-core-admin-backend'));
// The Scaffolder actions looker-core:access:request, looker-core:access:replace-user, looker-core:team:onboard:
backend.add(
  import('@belayline/backstage-plugin-scaffolder-backend-module-looker-core-admin'),
);
backend.start();
