import {
  DEVELOPER_PERMISSIONS,
  KNOWN_PERMISSIONS,
  STANDARD_PERMISSIONS,
  VIEWER_PERMISSION,
  classifyLicenceTier,
  effectiveLicenceTier,
} from './licenceTier';

// Source: https://docs.cloud.google.com/looker/docs/admin-panel-users-roles, section "Permissions and Looker
// licenses" (read 2026-12-06).
describe('classifyLicenceTier', () => {
  it('pins the documented permission lists', () => {
    expect([...DEVELOPER_PERMISSIONS].sort()).toEqual(
      [
        'develop',
        'manage_models',
        'see_datagroups',
        'see_logs',
        'see_pdts',
        'sudo',
      ].sort(),
    );
    expect([...STANDARD_PERMISSIONS].sort()).toEqual(
      [
        'create_prefetches',
        'explore',
        'manage_homepage',
        'manage_spaces',
        'save_content',
        'see_queries',
        'see_schedules',
        'see_system_activity',
        'see_users',
        'use_sql_runner',
        'save_agents',
        'admin_agents',
      ].sort(),
    );
  });

  it.each(DEVELOPER_PERMISSIONS.map(p => [p]))(
    '%s alone makes a developer',
    permission => {
      expect(classifyLicenceTier({ permissions: [permission] }).tier).toBe(
        'developer',
      );
    },
  );

  it.each(STANDARD_PERMISSIONS.map(p => [p]))(
    '%s with access_data makes a standard user',
    permission => {
      expect(
        classifyLicenceTier({ permissions: ['access_data', permission] }).tier,
      ).toBe('standard');
    },
  );

  it.each([
    ['access_data only', ['access_data'], 'viewer'],
    [
      'chat_with_explore does not raise a viewer',
      ['access_data', 'chat_with_explore'],
      'viewer',
    ],
    [
      'viewer-level permissions without access_data',
      ['see_looks', 'see_user_dashboards'],
      'none',
    ],
    ['no permission', [], 'none'],
    [
      'developer wins over standard',
      ['see_users', 'develop', 'access_data'],
      'developer',
    ],
    [
      'see_users and access_data (the API user)',
      ['see_users', 'see_system_activity', 'access_data'],
      'standard',
    ],
  ])('%s', (_name, permissions, tier) => {
    expect(
      classifyLicenceTier({ permissions: permissions as string[] }).tier,
    ).toBe(tier);
  });

  it('classifies the Admin role as developer even without listed permissions', () => {
    expect(classifyLicenceTier({ permissions: [], isAdmin: true }).tier).toBe(
      'developer',
    );
  });

  it('reports the permissions that decided the tier', () => {
    const result = classifyLicenceTier({
      permissions: ['access_data', 'explore', 'see_looks', 'see_users'],
    });
    expect(result.decidingPermissions).toEqual(['explore', 'see_users']);
  });

  it('is monotonic: adding a permission never lowers the tier', () => {
    const rank = { none: 0, viewer: 1, standard: 2, developer: 3 };
    const all = [
      'access_data',
      'chat_with_explore',
      ...STANDARD_PERMISSIONS,
      ...DEVELOPER_PERMISSIONS,
    ];
    for (const base of all) {
      for (const extra of all) {
        const before = classifyLicenceTier({ permissions: [base] }).tier;
        const after = classifyLicenceTier({ permissions: [base, extra] }).tier;
        expect(rank[after]).toBeGreaterThanOrEqual(rank[before]);
      }
    }
  });
});

describe('effectiveLicenceTier', () => {
  const roles = {
    r1: { permissions: ['access_data', 'see_lookml_dashboards'] },
    r2: { permissions: ['access_data', 'explore'] },
    r3: { permissions: ['develop'] },
    admin: { permissions: [], isAdmin: true },
  };

  it('takes the union of direct roles and roles inherited from groups', () => {
    expect(
      effectiveLicenceTier(
        { roleIds: ['r1'], groupIds: ['g1'], isDisabled: false },
        roles,
        { g1: ['r2'] },
      ),
    ).toBe('standard');
  });

  it('returns none for a disabled user, whatever the roles', () => {
    expect(
      effectiveLicenceTier(
        { roleIds: ['r3'], groupIds: [], isDisabled: true },
        roles,
        {},
      ),
    ).toBe('none');
  });

  it('ignores unknown role ids and groups without roles', () => {
    expect(
      effectiveLicenceTier(
        { roleIds: ['missing', 'r1'], groupIds: ['g9'], isDisabled: false },
        roles,
        {},
      ),
    ).toBe('viewer');
  });

  it('classifies a user holding the Admin role as developer', () => {
    expect(
      effectiveLicenceTier(
        { roleIds: ['admin'], groupIds: [], isDisabled: false },
        roles,
        {},
      ),
    ).toBe('developer');
  });
});

describe('effectiveLicenceTier with a roleName -> tier fallback (#31)', () => {
  // The read-only API user may not read permission sets: the fallback names the tier of a role by its name.
  const roles = {
    r1: { name: 'Analysts', permissions: [] },
    r2: {
      name: 'Viewers',
      permissions: ['access_data', 'see_lookml_dashboards'],
    },
    r3: { name: 'Builders', permissions: [] },
  };

  it('raises the tier to the fallback of a role named there, never lowers it', () => {
    const fallback = { analysts: 'standard', builders: 'developer' } as const;
    expect(
      effectiveLicenceTier(
        { roleIds: ['r1', 'r2'], groupIds: [], isDisabled: false },
        roles,
        {},
        fallback,
      ),
    ).toBe('standard');
    expect(
      effectiveLicenceTier(
        { roleIds: ['r2'], groupIds: ['g1'], isDisabled: false },
        roles,
        { g1: ['r3'] },
        fallback,
      ),
    ).toBe('developer');
    expect(
      effectiveLicenceTier(
        { roleIds: ['r2'], groupIds: [], isDisabled: false },
        roles,
        {},
        { viewers: 'viewer' },
      ),
    ).toBe('viewer');
  });

  it('matches role names case-insensitively and keeps none for a disabled user', () => {
    expect(
      effectiveLicenceTier(
        { roleIds: ['r1'], groupIds: [], isDisabled: false },
        roles,
        {},
        { ANALYSTS: 'viewer' },
      ),
    ).toBe('viewer');
    expect(
      effectiveLicenceTier(
        { roleIds: ['r3'], groupIds: [], isDisabled: true },
        roles,
        {},
        { builders: 'developer' },
      ),
    ).toBe('none');
  });
});

describe('unknown permissions', () => {
  it('ignores names outside the documented list for the tier but reports them, sorted', () => {
    expect(
      classifyLicenceTier({
        permissions: [
          'access_data',
          'future_permission',
          'another_new_one',
          'see_looks',
        ],
      }),
    ).toEqual({
      tier: 'viewer',
      decidingPermissions: ['access_data'],
      unknownPermissions: ['another_new_one', 'future_permission'],
    });
  });

  it('knows every permission the classification lists, and the 75 of the documented table', () => {
    for (const p of [
      ...DEVELOPER_PERMISSIONS,
      ...STANDARD_PERMISSIONS,
      VIEWER_PERMISSION,
    ]) {
      expect(KNOWN_PERMISSIONS).toContain(p);
    }
    expect(new Set(KNOWN_PERMISSIONS).size).toBe(75);
    expect(
      classifyLicenceTier({ permissions: KNOWN_PERMISSIONS })
        .unknownPermissions,
    ).toEqual([]);
  });
});
