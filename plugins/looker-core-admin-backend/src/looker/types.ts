/**
 * Read-only Looker API 4.0 contract used by the sync and activity jobs (ADR 0002). Two implementations: the live
 * client (`liveClient.ts`) and the deterministic simulator (`simulator.ts`). Sources:
 * - https://docs.cloud.google.com/looker/docs/reference/looker-api/latest/methods/User/all_users
 * - https://docs.cloud.google.com/looker/docs/reference/looker-api/latest/methods/Role/all_roles
 * - https://docs.cloud.google.com/looker/docs/reference/looker-api/latest/methods/Role/role_groups
 * - https://docs.cloud.google.com/looker/docs/reference/looker-api/latest/methods/Group/all_groups
 * - https://docs.cloud.google.com/looker/docs/reference/looker-api/latest/methods/Query/run_inline_query
 */

/** A Looker user, reduced to what governance needs. @public */
export interface LookerUser {
  id: string;
  /** Lowercased; absent for accounts without an e-mail. */
  email?: string;
  isDisabled: boolean;
  isServiceAccount: boolean;
  /** `role_ids` as the API returns it (whether it includes group roles is not documented: see `listRoleGroupIds`). */
  roleIds: string[];
  groupIds: string[];
  /** Latest `logged_in_at` over the user's sign-in credentials, ISO 8601. */
  lastLoginAt?: string;
}

/** @public */
export interface LookerRole {
  id: string;
  name: string;
  permissions: string[];
  /** `permission_set.all_access`: a role with every permission, which includes the Developer ones. */
  allAccess: boolean;
}

/** @public */
export interface LookerGroup {
  id: string;
  name: string;
  /** Mirrored from an identity provider (Google Groups mirroring, ADR 0002 fact 4). */
  externallyManaged: boolean;
  externalGroupId?: string;
}

/** An inline query on the `system__activity` model (the field list is configuration until #32 closes). @public */
export interface SystemActivityQuery {
  view: string;
  fields: string[];
  filters?: Record<string, string>;
  sorts?: string[];
  /** Row limit; -1 means unlimited (run_inline_query). */
  limit?: number;
}

/** @public */
export interface LookerApiClient {
  listUsers(): Promise<LookerUser[]>;
  listRoles(): Promise<LookerRole[]>;
  /** Groups holding the role (`GET /roles/{role_id}/groups`), to resolve roles inherited through groups. */
  listRoleGroupIds(roleId: string): Promise<string[]>;
  listGroups(): Promise<LookerGroup[]>;
  runSystemActivityQuery(
    query: SystemActivityQuery,
  ): Promise<Array<Record<string, unknown>>>;
}

/** @public */
export type LookerApiErrorCode =
  | 'LOOKER_AUTH'
  | 'LOOKER_HTTP'
  | 'LOOKER_PAYLOAD'
  | 'LOOKER_UNAVAILABLE';

/**
 * Failure of a Looker API call. The message names the operation, the HTTP status or the field path; it never
 * carries a credential, a token or a response body.
 *
 * @public
 */
export class LookerApiError extends Error {
  readonly name = 'LookerApiError';
  constructor(
    readonly code: LookerApiErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
