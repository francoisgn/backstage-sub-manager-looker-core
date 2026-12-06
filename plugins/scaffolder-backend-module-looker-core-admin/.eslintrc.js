// Import boundary (ADR 0001): backend packages never import the frontend or browser-side Backstage packages; they
// share types and constants through the `-common` package.
const boundary = require('../../scripts/eslint-import-boundary.cjs');

module.exports = boundary(__dirname, [
  '@belayline/backstage-plugin-looker-core-admin',
  '@belayline/backstage-plugin-looker-core-admin/**',
  '@belayline/backstage-plugin-looker-core-admin-backend',
  '@belayline/backstage-plugin-looker-core-admin-backend/**',
  '@backstage/core-*',
  '@backstage/core-*/**',
  '@backstage/frontend-*',
  '@backstage/frontend-*/**',
  '@backstage/plugin-*-react',
  '@backstage/plugin-*-react/**',
]);
