// Import boundary (ADR 0001): `-common` is isomorphic. It imports no Backstage backend or frontend package and none
// of the three other packages of this plugin; `@backstage/plugin-*-common` (role `common-library`) is allowed.
const boundary = require('../../scripts/eslint-import-boundary.cjs');

module.exports = boundary(__dirname, [
  '@gcp-backstage/backstage-plugin-looker-core-admin',
  '@gcp-backstage/backstage-plugin-looker-core-admin/**',
  '@gcp-backstage/backstage-plugin-looker-core-admin-backend',
  '@gcp-backstage/backstage-plugin-looker-core-admin-backend/**',
  '@gcp-backstage/backstage-plugin-scaffolder-backend-module-looker-core-admin',
  '@gcp-backstage/backstage-plugin-scaffolder-backend-module-looker-core-admin/**',
  '@backstage/backend-*',
  '@backstage/backend-*/**',
  '@backstage/plugin-*',
  '@backstage/plugin-*/**',
  '!@backstage/plugin-*-common',
  '!@backstage/plugin-*-common/**',
  '@backstage/core-*',
  '@backstage/core-*/**',
  '@backstage/frontend-*',
  '@backstage/frontend-*/**',
  'express',
  'express/**',
  'knex',
  'knex/**',
  'pg',
  'pg/**',
]);
