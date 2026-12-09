import {
  detectDrift,
  effectiveLicenceTier,
} from '@gcp-backstage/backstage-plugin-looker-core-admin-common';
import { createLiveLookerApiClient } from './liveClient';
import {
  SIMULATED_ACTIVITY_FIELDS,
  createLookerSimulation,
  createSimulatedLookerApiClient,
  type LookerSimulation,
} from './simulator';
import { LookerApiError, type LookerApiClient } from './types';

const DAY = 86_400_000;
const NOW = Date.parse('2026-03-01T00:00:00.000Z');
const groups = [
  {
    id: 'env-a:dev@example.com',
    groupEmail: 'dev@example.com',
    licenceTier: 'developer' as const,
  },
  {
    id: 'env-a:std@example.com',
    groupEmail: 'std@example.com',
    licenceTier: 'standard' as const,
  },
  {
    id: 'env-a:view@example.com',
    groupEmail: 'view@example.com',
    licenceTier: 'viewer' as const,
  },
];
const sim = () => createLookerSimulation({ env: 'env-a', groups, now: NOW });

async function tiers(client: LookerApiClient) {
  const roles = await client.listRoles();
  const byId = Object.fromEntries(
    roles.map(r => [
      r.id,
      { permissions: r.permissions, isAdmin: r.allAccess },
    ]),
  );
  const groupRoleIds: Record<string, string[]> = {};
  for (const r of roles) {
    for (const g of await client.listRoleGroupIds(r.id)) {
      (groupRoleIds[g] ??= []).push(r.id);
    }
  }
  const users = await client.listUsers();
  return users.map(u => ({
    ...u,
    effectiveTier: effectiveLicenceTier(u, byId, groupRoleIds),
  }));
}

describe('Looker simulation', () => {
  it('is deterministic', async () => {
    const a = createSimulatedLookerApiClient({ 'env-a': sim() }, 'env-a');
    const b = createSimulatedLookerApiClient({ 'env-a': sim() }, 'env-a');
    expect(await a.listUsers()).toEqual(await b.listUsers());
    expect(sim().groupMembers).toEqual(sim().groupMembers);
  });

  it('answers 404 for an unknown environment, like the real API', async () => {
    const client = createSimulatedLookerApiClient({ 'env-a': sim() }, 'env-z');
    const err = await client.listUsers().catch(e => e);
    expect(err).toBeInstanceOf(LookerApiError);
    expect(err.status).toBe(404);
  });

  it('holds every case of the dataset', async () => {
    const s = sim();
    const users = await tiers(
      createSimulatedLookerApiClient({ 'env-a': s }, 'env-a'),
    );
    const active = users.filter(u => !u.isDisabled && !u.isServiceAccount);
    for (const tier of ['developer', 'standard', 'viewer']) {
      expect(active.some(u => u.effectiveTier === tier)).toBe(true);
    }
    const idle = (days: number) =>
      users.find(
        u => u.lastLoginAt === new Date(NOW - days * DAY).toISOString(),
      );
    expect(idle(31)).toBeDefined();
    expect(idle(46)).toBeDefined();
    expect(idle(61)).toBeDefined();
    expect(users.some(u => u.isServiceAccount)).toBe(true);
    expect(users.some(u => u.isDisabled)).toBe(true);
    const members = Object.values(s.groupMembers)
      .flat()
      .map(m => m.email);
    const lookerEmails = new Set(users.map(u => u.email));
    expect(members.some(m => !lookerEmails.has(m))).toBe(true); // never signed in
  });

  it('makes the drift engine find each intentional case exactly once', async () => {
    const s: LookerSimulation = sim();
    const users = await tiers(
      createSimulatedLookerApiClient({ 'env-a': s }, 'env-a'),
    );
    const result = detectDrift(
      {
        env: 'env-a',
        graceDays: 14,
        excludedEmails: [],
        groups: groups.map(g => ({
          id: g.id,
          licenceTier: g.licenceTier,
          members: s.groupMembers[g.groupEmail],
        })),
        lookerUsers: users.map(u => ({ ...u, email: u.email! })),
        iamBindings: s.iamBindings,
        recentRemovals: [],
      },
      NOW,
    );
    const found = result.findings
      .map(f => `${f.type}|${f.subjectEmail}`)
      .sort();
    expect(found).toEqual(
      s.intentionalDrift.map(d => `${d.type}|${d.subjectEmail}`).sort(),
    );
    expect(new Set(s.intentionalDrift.map(d => d.type))).toEqual(
      new Set([
        'unmanaged_looker_user',
        'tier_mismatch',
        'orphaned_group_member',
        'direct_iam_binding',
      ]),
    );
  });

  it('answers the activity query with the requested fields', async () => {
    const client = createSimulatedLookerApiClient({ 'env-a': sim() }, 'env-a');
    const rows = await client.runSystemActivityQuery({
      view: 'user',
      fields: [
        SIMULATED_ACTIVITY_FIELDS.email,
        SIMULATED_ACTIVITY_FIELDS.lastLoginAt,
        'other.field',
      ],
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(Object.keys(rows[0]).sort()).toEqual(
      [
        SIMULATED_ACTIVITY_FIELDS.email,
        SIMULATED_ACTIVITY_FIELDS.lastLoginAt,
        'other.field',
      ].sort(),
    );
    expect(rows[0]['other.field']).toBeNull();
  });
});

describe('contract: the live client and the simulator agree', () => {
  /** Serves the simulation in the Looker API 4.0 JSON shapes to the live client. */
  function liveOver(s: LookerSimulation): LookerApiClient {
    const fetch = async (url: string, init: any) => {
      const u = new URL(url);
      const json = (body: unknown) => ({
        ok: true,
        status: 200,
        json: async () => body,
      });
      if (u.pathname === '/api/4.0/login') {
        return json({
          access_token: 't',
          token_type: 'Bearer',
          expires_in: 3600,
        });
      }
      const page = <T>(all: T[]) => {
        const offset = Number(u.searchParams.get('offset') ?? 0);
        const limit = Number(u.searchParams.get('limit') ?? all.length);
        return all.slice(offset, offset + limit);
      };
      if (u.pathname === '/api/4.0/users') {
        return json(
          page(
            s.state.users.map(x => ({
              id: x.id,
              email: x.email,
              is_disabled: x.isDisabled,
              is_service_account: x.isServiceAccount,
              role_ids: x.roleIds,
              group_ids: x.groupIds,
              credentials_google: x.lastLoginAt
                ? { logged_in_at: x.lastLoginAt }
                : null,
            })),
          ),
        );
      }
      if (u.pathname === '/api/4.0/roles') {
        return json(
          s.state.roles.map(r => ({
            id: r.id,
            name: r.name,
            permission_set: {
              all_access: r.allAccess,
              permissions: r.permissions,
            },
          })),
        );
      }
      const m = u.pathname.match(/^\/api\/4\.0\/roles\/([^/]+)\/groups$/);
      if (m) {
        return json(
          (s.state.roleGroups[m[1]] ?? []).map(id => ({
            id,
            name: s.state.groups.find(g => g.id === id)!.name,
          })),
        );
      }
      if (u.pathname === '/api/4.0/groups') {
        return json(
          page(
            s.state.groups.map(g => ({
              id: g.id,
              name: g.name,
              externally_managed: g.externallyManaged,
              external_group_id: g.externalGroupId,
            })),
          ),
        );
      }
      expect(init).toBeUndefined(); // unexpected route
      throw new Error('unexpected');
    };
    return createLiveLookerApiClient({
      baseUrl: 'https://looker-a.example.test',
      clientId: 'id',
      clientSecret: 'secret',
      origin: 'JOB',
      fetch,
      pageSize: 7,
    });
  }

  it.each(['listUsers', 'listRoles', 'listGroups'] as const)(
    '%s',
    async method => {
      const s = sim();
      const simulated = createSimulatedLookerApiClient({ 'env-a': s }, 'env-a');
      expect(await liveOver(s)[method]()).toEqual(await simulated[method]());
    },
  );

  it('listRoleGroupIds', async () => {
    const s = sim();
    const simulated = createSimulatedLookerApiClient({ 'env-a': s }, 'env-a');
    for (const r of await simulated.listRoles()) {
      expect(await liveOver(s).listRoleGroupIds(r.id)).toEqual(
        await simulated.listRoleGroupIds(r.id),
      );
    }
  });
});
