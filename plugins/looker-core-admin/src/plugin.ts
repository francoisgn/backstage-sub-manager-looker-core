import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { LOOKER_CORE_ADMIN_PLUGIN_ID } from '@gcp-backstage/backstage-plugin-looker-core-admin-common';

/**
 * Frontend plugin of looker-core-admin (new frontend system). Pages and the entity tab arrive with LOT-004.
 *
 * @public
 */
export const lookerCoreAdminPlugin = createFrontendPlugin({
  pluginId: LOOKER_CORE_ADMIN_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [],
});
