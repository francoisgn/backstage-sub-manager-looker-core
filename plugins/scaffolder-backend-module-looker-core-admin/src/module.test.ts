import { startTestBackend } from '@backstage/backend-test-utils';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { scaffolderModuleLookerCoreAdmin } from './module';
import defaultExport from './index';

describe('scaffolderModuleLookerCoreAdmin', () => {
  it('is the default export and registers with the scaffolder actions extension point', async () => {
    expect(defaultExport).toBe(scaffolderModuleLookerCoreAdmin);
    const addActions = jest.fn();
    await startTestBackend({
      extensionPoints: [[scaffolderActionsExtensionPoint, { addActions }]],
      features: [scaffolderModuleLookerCoreAdmin],
    });
    expect(addActions).toHaveBeenCalledTimes(1);
  });
});
