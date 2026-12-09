// Frontend wiring of looker-core-admin. The pages and the entity tab ship with LOT-004; this file shows both systems.

// 1. New frontend system (packages/app/src/App.tsx): features are discovered or added explicitly.
import { createApp } from '@backstage/frontend-defaults';
import lookerCoreAdminPlugin from '@gcp-backstage/backstage-plugin-looker-core-admin';

export const app = createApp({
  features: [lookerCoreAdminPlugin],
});

// 2. Legacy frontend system: a `createPlugin` export from the same components is planned (LOT-004), with
//    <LookerCoreAdminPage /> mounted at /looker-core and <EntityLookerCoreContent /> as an entity tab:
//
//    <Route path="/looker-core" element={<LookerCoreAdminPage />} />
//    <EntityLayout.Route path="/looker-core" title="Looker">
//      <EntityLookerCoreContent />
//    </EntityLayout.Route>
