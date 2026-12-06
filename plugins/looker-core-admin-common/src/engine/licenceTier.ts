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

/**
 * Every permission of the permissions table of the same page (75 rows, read 2026-12-06), in the page's order. A name
 * outside it is ignored by the classification and reported as unknown (a newer Looker release, or a typo).
 *
 * @public
 */
export const KNOWN_PERMISSIONS: readonly string[] = [
  'access_data',
  'see_lookml_dashboards',
  'see_looks',
  'see_user_dashboards',
  'explore',
  'create_table_calculations',
  'create_custom_fields',
  'can_create_forecast',
  'can_override_vis_config',
  'save_content',
  'save_dashboards',
  'save_looks',
  'create_public_looks',
  'download_with_limit',
  'download_without_limit',
  'schedule_look_emails',
  'schedule_external_look_emails',
  'create_alerts',
  'follow_alerts',
  'send_to_s3',
  'send_to_sftp',
  'send_outgoing_webhook',
  'send_to_integration',
  'schedule_without_limit',
  'see_sql',
  'see_lookml',
  'develop',
  'deploy',
  'support_access_toggle',
  'manage_project_models',
  'use_global_connections',
  'manage_project_connections_restricted',
  'manage_project_connections',
  'see_ci',
  'manage_ci',
  'use_sql_runner',
  'certify_content',
  'clear_cache_refresh',
  'see_drill_overlay',
  'manage_schedules',
  'manage_spaces',
  'manage_homepage',
  'manage_models',
  'create_prefetches',
  'login_special_email',
  'embed_browse_spaces',
  'embed_save_shared_space',
  'manage_embed_settings',
  'manage_themes',
  'manage_internal_themes',
  'manage_privatelabel',
  'see_alerts',
  'see_queries',
  'see_logs',
  'see_users',
  'sudo',
  'manage_groups',
  'manage_roles',
  'manage_user_attributes',
  'see_schedules',
  'see_pdts',
  'see_datagroups',
  'update_datagroups',
  'see_system_activity',
  'see_admin',
  'mobile_app_access',
  'manage_modelsets_restricted',
  'upload_data',
  'create_self_service_from_table',
  'gemini_in_looker',
  'chat_with_agent',
  'chat_with_explore',
  'save_agents',
  'publish_agent_externally',
  'admin_agents',
];

/** @public */
export type LicenceTierOrNone = LicenceTier | 'none';

/** @public */
export interface LicenceTierClassification {
  tier: LicenceTierOrNone;
  /** The permissions that decided the tier, sorted; empty for `none` and for the Admin role. */
  decidingPermissions: string[];
  /** Held permissions absent from `KNOWN_PERMISSIONS`, sorted (diagnostics; they never change the tier). */
  unknownPermissions: string[];
}

const KNOWN = new Set(KNOWN_PERMISSIONS);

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
  const unknownPermissions = [...held].filter(p => !KNOWN.has(p)).sort();
  const result = (tier: LicenceTierOrNone, decidingPermissions: string[]) => ({
    tier,
    decidingPermissions,
    unknownPermissions,
  });
  const pick = (list: readonly string[]) =>
    list.filter(p => held.has(p)).sort();
  const developer = pick(DEVELOPER_PERMISSIONS);
  if (input.isAdmin || developer.length > 0)
    return result('developer', developer);
  const standard = pick(STANDARD_PERMISSIONS);
  if (standard.length > 0) return result('standard', standard);
  if (held.has(VIEWER_PERMISSION)) return result('viewer', [VIEWER_PERMISSION]);
  return result('none', []);
}

/** A Looker role reduced to what the classification needs. @public */
export interface RolePermissions {
  /** Role name, matched (lowercased) against the `roleName -> tier` fallback. */
  name?: string;
  permissions: readonly string[];
  isAdmin?: boolean;
}

const TIER_RANK: Record<LicenceTierOrNone, number> = {
  none: 0,
  viewer: 1,
  standard: 2,
  developer: 3,
};

function fallbackTier(
  name: string | undefined,
  fallback: Readonly<Record<string, LicenceTier>>,
): LicenceTier | undefined {
  if (name === undefined) return undefined;
  const wanted = name.trim().toLowerCase();
  const key = Object.keys(fallback).find(
    k => k.trim().toLowerCase() === wanted,
  );
  return key === undefined ? undefined : fallback[key];
}

/**
 * Effective licence tier of a Looker user: the union of the permissions of its direct roles and of the roles of its
 * groups. A disabled user holds no seat. `roleTierFallback` (keys lowercased role names, #31) raises the tier of a
 * role named there, for an API user that cannot read permission sets; it never lowers the tier.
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
  roleTierFallback: Readonly<Record<string, LicenceTier>> = {},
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
  const fallbackTiers: LicenceTier[] = [];
  for (const roleId of roleIds) {
    const role = Object.prototype.hasOwnProperty.call(roles, roleId)
      ? roles[roleId]
      : undefined;
    if (!role) continue;
    permissions.push(...role.permissions);
    isAdmin = isAdmin || Boolean(role.isAdmin);
    const named = fallbackTier(role.name, roleTierFallback);
    if (named) fallbackTiers.push(named);
  }
  return [
    classifyLicenceTier({ permissions, isAdmin }).tier,
    ...fallbackTiers,
  ].sort((a, b) => TIER_RANK[b] - TIER_RANK[a])[0];
}
