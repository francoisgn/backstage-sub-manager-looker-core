import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Backstage permissions of looker-core-admin (spec §5.2 and §7.1, SUITE.md §5: prefix `looker.`). The backend
 * enforces every one of them; the frontend only hides what the backend would refuse.
 *
 * @public
 */
export const lookerRequestCreatePermission = createPermission({
  name: 'looker.request.create',
  attributes: { action: 'create' },
});

/** @public */
export const lookerRequestReadPermission = createPermission({
  name: 'looker.request.read',
  attributes: { action: 'read' },
});

/** @public */
export const lookerRequestApprovePermission = createPermission({
  name: 'looker.request.approve',
  attributes: { action: 'update' },
});

/** @public */
export const lookerUserReplacePermission = createPermission({
  name: 'looker.user.replace',
  attributes: { action: 'update' },
});

/** @public */
export const lookerReportingReadPermission = createPermission({
  name: 'looker.reporting.read',
  attributes: { action: 'read' },
});

/** @public */
export const lookerAdminReadPermission = createPermission({
  name: 'looker.admin.read',
  attributes: { action: 'read' },
});

/** @public */
export const lookerAdminManagePermission = createPermission({
  name: 'looker.admin.manage',
  attributes: { action: 'update' },
});

/**
 * Every permission of the plugin, registered by the backend with `coreServices.permissionsRegistry`.
 *
 * @public
 */
export const lookerCoreAdminPermissions = [
  lookerRequestCreatePermission,
  lookerRequestReadPermission,
  lookerRequestApprovePermission,
  lookerUserReplacePermission,
  lookerReportingReadPermission,
  lookerAdminReadPermission,
  lookerAdminManagePermission,
];
