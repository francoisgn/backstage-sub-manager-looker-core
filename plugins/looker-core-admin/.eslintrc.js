// Import boundary (ADR 0001): the frontend never imports the backend, the Scaffolder module or any Node-side
// Backstage package; it shares types and constants through the `-common` package.
const boundary = require('../../scripts/eslint-import-boundary.cjs');

module.exports = boundary(__dirname, [
  '@belayline/backstage-plugin-looker-core-admin-backend',
  '@belayline/backstage-plugin-looker-core-admin-backend/**',
  '@belayline/backstage-plugin-scaffolder-backend-module-looker-core-admin',
  '@belayline/backstage-plugin-scaffolder-backend-module-looker-core-admin/**',
  '@backstage/backend-*',
  '@backstage/backend-*/**',
  '@backstage/plugin-*-backend',
  '@backstage/plugin-*-backend/**',
  '@backstage/plugin-*-backend-module-*',
  '@backstage/plugin-*-backend-module-*/**',
  '@backstage/plugin-*-node',
  '@backstage/plugin-*-node/**',
]);
