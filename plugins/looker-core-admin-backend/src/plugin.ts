import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  LOOKER_CORE_ADMIN_CONFIG_ROOT,
  LOOKER_CORE_ADMIN_PLUGIN_ID,
  lookerCoreAdminPermissions,
  readLookerCoreAdminConfig,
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
        const result = readLookerCoreAdminConfig(
          config.getOptional(LOOKER_CORE_ADMIN_CONFIG_ROOT),
          { production: process.env.NODE_ENV === 'production' },
        );
        if (!result.configured) {
          logger.warn(
            `${LOOKER_CORE_ADMIN_CONFIG_ROOT} is not configured: the plugin starts and serves only GET /v1/health`,
          );
        } else {
          result.warnings.forEach(w => logger.warn(w));
          // Issues carry a key path and a message, never the configured value (no secret in logs).
          result.issues.forEach(i => logger.error(`${i.path}: ${i.message}`));
          if (!result.config || result.issues.length > 0) {
            throw new Error(
              `Invalid ${LOOKER_CORE_ADMIN_CONFIG_ROOT} configuration: ${result.issues
                .map(i => i.path)
                .join(', ')}`,
            );
          }
          logger.info(
            `${LOOKER_CORE_ADMIN_CONFIG_ROOT}: ${
              result.config.environments.length
            } environment(s), shadow mode ${
              result.config.shadowMode ? 'on' : 'off'
            }`,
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
