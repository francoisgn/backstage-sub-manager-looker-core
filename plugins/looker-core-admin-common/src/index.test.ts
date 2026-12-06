import {
  LOOKER_CORE_ADMIN_API_VERSION,
  LOOKER_CORE_ADMIN_CONFIG_ROOT,
  LOOKER_CORE_ADMIN_PLUGIN_ID,
  lookerCoreAdminPermissions,
} from './index';

describe('looker-core-admin-common', () => {
  it('exposes the suite identifiers of the plugin', () => {
    expect(LOOKER_CORE_ADMIN_PLUGIN_ID).toBe('looker-core-admin');
    expect(LOOKER_CORE_ADMIN_API_VERSION).toBe('v1');
    expect(LOOKER_CORE_ADMIN_CONFIG_ROOT).toBe('lookerCoreAdmin');
  });

  it('declares the seven permissions of the spec, all under the looker. prefix, without duplicates', () => {
    const names = lookerCoreAdminPermissions.map(p => p.name);
    expect(names).toEqual([
      'looker.request.create',
      'looker.request.read',
      'looker.request.approve',
      'looker.user.replace',
      'looker.reporting.read',
      'looker.admin.read',
      'looker.admin.manage',
    ]);
    expect(new Set(names).size).toBe(names.length);
  });
});
