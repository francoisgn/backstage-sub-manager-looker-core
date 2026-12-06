import { lookerCoreAdminPlugin } from './plugin';
import defaultExport from './index';

describe('looker-core-admin frontend plugin', () => {
  it('is the default export, with the plugin id looker-core-admin', () => {
    expect(defaultExport).toBe(lookerCoreAdminPlugin);
    expect(lookerCoreAdminPlugin.pluginId).toBe('looker-core-admin');
  });
});
