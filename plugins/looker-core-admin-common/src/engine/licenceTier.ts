import type { LicenceTier } from '../model/types';

// Source of both lists: https://docs.cloud.google.com/looker/docs/admin-panel-users-roles, section "Permissions and
// Looker licenses" (read 2026-12-06, ADR 0002 fact 2). Looker (Google Cloud core) has no `sudo` permission (same
// page); it stays in the list so the classification matches the documentation verbatim.

/** Any of these makes a Developer (Admin) user. @public */
export const DEVELOPER_PERMISSIONS: readonly string[] = [
  'develop',
  'manage_models',
  'see_datagroups',
  'see_logs',
  'see_pdts',
  'sudo',
];

/** Any of these (and none of the Developer ones) makes a Standard (Creator) user. @public */
export const STANDARD_PERMISSIONS: readonly string[] = [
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
];

/** The permission that makes a Viewer when none of the above is held. @public */
export const VIEWER_PERMISSION = 'access_data';

/** @public */
export type LicenceTierOrNone = LicenceTier | 'none';

/** @public */
export interface LicenceTierClassification {
  tier: LicenceTierOrNone;
  /** The permissions that decided the tier, sorted; empty for `none` and for the Admin role. */
  decidingPermissions: string[];
}

/**
 * Classifies a set of Looker permissions under the Looker licence (pure).
 *
 * @public
 */
export function classifyLicenceTier(input: {
  permissions: Iterable<string>;
  isAdmin?: boolean;
}): LicenceTierClassification {
  const held = new Set(input.permissions);
  const pick = (list: readonly string[]) =>
    list.filter(p => held.has(p)).sort();
  const developer = pick(DEVELOPER_PERMISSIONS);
  if (input.isAdmin || developer.length > 0) {
    return { tier: 'developer', decidingPermissions: developer };
  }
  const standard = pick(STANDARD_PERMISSIONS);
  if (standard.length > 0) {
    return { tier: 'standard', decidingPermissions: standard };
  }
  if (held.has(VIEWER_PERMISSION)) {
    return { tier: 'viewer', decidingPermissions: [VIEWER_PERMISSION] };
  }
  return { tier: 'none', decidingPermissions: [] };
}

/** A Looker role reduced to what the classification needs. @public */
export interface RolePermissions {
  permissions: readonly string[];
  isAdmin?: boolean;
}

/**
 * Effective licence tier of a Looker user: the union of the permissions of its direct roles and of the roles of its
 * groups. A disabled user holds no seat.
 *
 * @public
 */
export function effectiveLicenceTier(
  user: {
    roleIds: readonly string[];
    groupIds: readonly string[];
    isDisabled: boolean;
  },
  roles: Readonly<Record<string, RolePermissions>>,
  groupRoleIds: Readonly<Record<string, readonly string[]>>,
): LicenceTierOrNone {
  if (user.isDisabled) {
    return 'none';
  }
  const roleIds = new Set(user.roleIds);
  for (const groupId of user.groupIds) {
    for (const roleId of groupRoleIds[groupId] ?? []) {
      roleIds.add(roleId);
    }
  }
  const permissions: string[] = [];
  let isAdmin = false;
  for (const roleId of roleIds) {
    const role = Object.prototype.hasOwnProperty.call(roles, roleId)
      ? roles[roleId]
      : undefined;
    if (!role) continue;
    permissions.push(...role.permissions);
    isAdmin = isAdmin || Boolean(role.isAdmin);
  }
  return classifyLicenceTier({ permissions, isAdmin }).tier;
}
