import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  LOOKER_CORE_ADMIN_CONFIG_ROOT,
  LOOKER_CORE_ADMIN_PLUGIN_ID,
  lookerCoreAdminPermissions,
} from '@belayline/backstage-plugin-looker-core-admin-common';
import { Router } from 'express';

/**
 * Backend plugin of looker-core-admin (New Backend System). Routes live under `/api/looker-core-admin/v1`
 * (SUITE.md §5); `GET /v1/health` is public.
 *
 * @public
 */
export const lookerCoreAdminPlugin = createBackendPlugin({
  pluginId: LOOKER_CORE_ADMIN_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        httpRouter: coreServices.httpRouter,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({ httpRouter, config, logger, permissionsRegistry }) {
        permissionsRegistry.addPermissions(lookerCoreAdminPermissions);
        if (!config.has(LOOKER_CORE_ADMIN_CONFIG_ROOT)) {
          logger.warn(
            `${LOOKER_CORE_ADMIN_CONFIG_ROOT} is not configured: the plugin starts and serves only GET /v1/health`,
          );
        }

        const router = Router();
        router.get('/v1/health', (_req, res) => {
          res.json({ status: 'ok' });
        });
        httpRouter.use(router);
        httpRouter.addAuthPolicy({
          path: '/v1/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
