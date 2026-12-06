import { createBackendModule } from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';

/**
 * Scaffolder module of looker-core-admin. The actions `looker-core:access:request`,
 * `looker-core:access:replace-user` and `looker-core:team:onboard` (spec §4.1) arrive with LOT-003.
 *
 * @public
 */
export const scaffolderModuleLookerCoreAdmin = createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'looker-core-admin',
  register(env) {
    env.registerInit({
      deps: { scaffolder: scaffolderActionsExtensionPoint },
      async init({ scaffolder }) {
        scaffolder.addActions();
      },
    });
  },
});
