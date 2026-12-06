import type {
  DriftFindingType,
  LicenceTier,
} from '@belayline/backstage-plugin-looker-core-admin-common';
import {
  LookerApiError,
  type LookerApiClient,
  type LookerGroup,
  type LookerRole,
  type LookerUser,
} from './types';

const DAY = 86_400_000;

/**
 * Field names the simulator answers on `system__activity`. They are simulator-only names: the real Explore and field
 * names are an open question (#32) and will come from configuration.
 *
 * @public
 */
export const SIMULATED_ACTIVITY_FIELDS = {
  email: 'simulated.user_email',
  lastLoginAt: 'simulated.last_login_at',
  lastQueryAt: 'simulated.last_query_at',
  queries30d: 'simulated.query_count_30d',
} as const;

/** A managed group as the simulation needs it. @public */
export interface SimulatedManagedGroup {
  id: string;
  groupEmail: string;
  licenceTier: LicenceTier;
}

/** @public */
export interface SimulatedActivity {
  email: string;
  lastLoginAt?: string;
  lastQueryAt?: string;
  queries30d: number;
}

/**
 * A deterministic Looker instance of one environment, with the Cloud Identity memberships and IAM bindings that go
 * with it, and the drift it contains on purpose (spec §7.2, SUITE.md §5 "Simulators").
 *
 * @public
 */
export interface LookerSimulation {
  env: string;
  state: {
    users: LookerUser[];
    roles: LookerRole[];
    groups: LookerGroup[];
    /** Role id → ids of the Looker groups holding it. */
    roleGroups: Record<string, string[]>;
    activity: SimulatedActivity[];
  };
  /** Group e-mail → direct members, to seed the simulated Cloud Identity groups client. */
  groupMembers: Record<string, Array<{ email: string; since: string }>>;
  /** IAM bindings of the instance project (`roles/looker.instanceUser`, ADR 0002 fact 3). */
  iamBindings: Array<{ role: string; member: string }>;
  intentionalDrift: Array<{ type: DriftFindingType; subjectEmail: string }>;
}

const INSTANCE_USER_ROLE = 'roles/looker.instanceUser';
// One role per licence tier, with permissions that classify it (ADR 0002 fact 2), plus an all-access Admin role.
const ROLES: LookerRole[] = [
  { id: '1', name: 'Admin', permissions: [], allAccess: true },
  {
    id: '2',
    name: 'Developer',
    permissions: ['access_data', 'explore', 'develop'],
    allAccess: false,
  },
  {
    id: '3',
    name: 'Standard',
    permissions: ['access_data', 'explore', 'save_content'],
    allAccess: false,
  },
  { id: '4', name: 'Viewer', permissions: ['access_data'], allAccess: false },
];
const ROLE_OF: Record<LicenceTier, string> = {
  developer: '2',
  standard: '3',
  viewer: '4',
};
const RANK: Record<LicenceTier, number> = {
  viewer: 1,
  standard: 2,
  developer: 3,
};

/**
 * Builds the simulation of one environment from its managed groups. Same input, same output: no randomness, no clock
 * read (`now` is passed in).
 *
 * @public
 */
export function createLookerSimulation(input: {
  env: string;
  groups: readonly SimulatedManagedGroup[];
  now: number;
}): LookerSimulation {
  const { env, now } = input;
  const at = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
  const mail = (local: string) =>
    `sim-${env}-${local}@example.com`.toLowerCase();
  const groups = [...input.groups].sort((a, b) => (a.id < b.id ? -1 : 1));

  const users: LookerUser[] = [];
  const activity: SimulatedActivity[] = [];
  const lookerGroups: LookerGroup[] = [];
  const roleGroups: Record<string, string[]> = {};
  const groupMembers: LookerSimulation['groupMembers'] = {};
  const iamBindings: LookerSimulation['iamBindings'] = [];
  const intentionalDrift: LookerSimulation['intentionalDrift'] = [];
  let nextUserId = 1;

  const addUser = (
    email: string,
    o: {
      groupIds?: string[];
      roleIds?: string[];
      idleDays?: number;
      serviceAccount?: boolean;
      disabled?: boolean;
    },
  ) => {
    const lastLoginAt = o.idleDays === undefined ? undefined : at(o.idleDays);
    users.push({
      id: String(nextUserId++),
      email,
      isDisabled: !!o.disabled,
      isServiceAccount: !!o.serviceAccount,
      roleIds: o.roleIds ?? [],
      groupIds: o.groupIds ?? [],
      ...(lastLoginAt ? { lastLoginAt } : {}),
    });
    activity.push({
      email,
      ...(lastLoginAt ? { lastLoginAt, lastQueryAt: lastLoginAt } : {}),
      queries30d: o.idleDays !== undefined && o.idleDays < 30 ? 12 : 0,
    });
  };

  groups.forEach((g, gi) => {
    const lookerGroupId = String(100 + gi);
    lookerGroups.push({
      id: lookerGroupId,
      name: g.groupEmail.split('@')[0],
      externallyManaged: true,
      externalGroupId: g.groupEmail,
    });
    (roleGroups[ROLE_OF[g.licenceTier]] ??= []).push(lookerGroupId);
    iamBindings.push({
      role: INSTANCE_USER_ROLE,
      member: `group:${g.groupEmail}`,
    });
    const members = (groupMembers[g.groupEmail] = [] as Array<{
      email: string;
      since: string;
    }>);
    for (let n = 1; n <= 3; n++) {
      const email = mail(`g${gi}-member-${n}`);
      members.push({ email, since: at(200) });
      addUser(email, { groupIds: [lookerGroupId], idleDays: 2 });
    }
    if (gi === 0) {
      for (const days of [31, 46, 61]) {
        const email = mail(`idle-${days}`);
        members.push({ email, since: at(200) });
        addUser(email, { groupIds: [lookerGroupId], idleDays: days });
      }
      // Users are created at first sign-in (ADR 0002 fact 3): no Looker account yet.
      const never = mail('never-signed-in');
      members.push({ email: never, since: at(200) });
      intentionalDrift.push({
        type: 'orphaned_group_member',
        subjectEmail: never,
      });
    }
  });

  // A tier mismatch needs a group below Developer: give one of its members a direct higher role.
  const lowest = groups.reduce<SimulatedManagedGroup | undefined>(
    (low, g) => (!low || RANK[g.licenceTier] < RANK[low.licenceTier] ? g : low),
    undefined,
  );
  if (lowest && lowest.licenceTier !== 'developer') {
    const gi = groups.indexOf(lowest);
    const email = mail('tier-mismatch');
    groupMembers[lowest.groupEmail].push({ email, since: at(200) });
    addUser(email, {
      groupIds: [String(100 + gi)],
      roleIds: [ROLE_OF.developer],
      idleDays: 1,
    });
    intentionalDrift.push({ type: 'tier_mismatch', subjectEmail: email });
  }

  const unmanaged = mail('unmanaged-developer');
  addUser(unmanaged, { roleIds: [ROLE_OF.developer], idleDays: 3 });
  intentionalDrift.push({
    type: 'unmanaged_looker_user',
    subjectEmail: unmanaged,
  });

  // Not drift: the API user is a service account, a disabled account holds no seat.
  addUser(mail('api-service-account'), {
    roleIds: [ROLE_OF.standard],
    serviceAccount: true,
    idleDays: 0,
  });
  addUser(mail('disabled'), {
    roleIds: [ROLE_OF.developer],
    disabled: true,
    idleDays: 90,
  });

  const direct = mail('direct-iam');
  iamBindings.push({ role: INSTANCE_USER_ROLE, member: `user:${direct}` });
  intentionalDrift.push({ type: 'direct_iam_binding', subjectEmail: direct });

  return {
    env,
    state: { users, roles: ROLES, groups: lookerGroups, roleGroups, activity },
    groupMembers,
    iamBindings,
    intentionalDrift,
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/**
 * The simulated Looker API of `env` in `world`. An environment the world does not hold answers 404, as an unknown
 * instance would.
 *
 * @public
 */
export function createSimulatedLookerApiClient(
  world: Readonly<Record<string, LookerSimulation>>,
  env: string,
): LookerApiClient {
  const sim = Object.prototype.hasOwnProperty.call(world, env)
    ? world[env]
    : undefined;
  const state = async () => {
    if (!sim)
      throw new LookerApiError('LOOKER_HTTP', 'simulated: HTTP 404', 404);
    return sim.state;
  };
  return {
    listUsers: async () => clone((await state()).users),
    listRoles: async () => clone((await state()).roles),
    listRoleGroupIds: async roleId =>
      clone((await state()).roleGroups[roleId] ?? []),
    listGroups: async () => clone((await state()).groups),
    async runSystemActivityQuery(q) {
      const byField: Record<string, keyof SimulatedActivity> =
        Object.fromEntries(
          Object.entries(SIMULATED_ACTIVITY_FIELDS).map(([k, f]) => [
            f,
            k as keyof SimulatedActivity,
          ]),
        );
      return (await state()).activity.map(a =>
        Object.fromEntries(
          q.fields.map(f => [f, byField[f] ? a[byField[f]] ?? null : null]),
        ),
      );
    },
  };
}
