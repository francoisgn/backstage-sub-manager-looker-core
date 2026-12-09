import { GcpCoreError } from '@gcp-backstage/backstage-plugin-gcp-core-common';
import {
  createGoogleCloudIdentityGroupsClient,
  type GcpHttpClient,
} from '@gcp-backstage/backstage-plugin-gcp-core-node';
import {
  createRequestBodySchema,
  readLookerCoreAdminConfig,
} from '@gcp-backstage/backstage-plugin-looker-core-admin-common';

/**
 * The plugin refuses, at request creation (400) and at start (configuration), every address gcp-core's Cloud Identity
 * client would refuse before its call: so a request it accepts never ends `failed` for its format. Checked against the
 * REAL client of the pinned gcp-core, over a stub HTTP layer that answers every call.
 */

const http: GcpHttpClient = {
  async request<T>(req: { url: string }): Promise<T> {
    if (req.url.endsWith('/groups:lookup')) return { name: 'groups/g1' } as T;
    return {} as T;
  },
};

/** Whether the real client accepts the address (as member, or as group): false only on its own INVALID_REQUEST. */
async function clientAccepts(
  kind: 'member' | 'group',
  address: string,
): Promise<boolean> {
  const client = createGoogleCloudIdentityGroupsClient({ http });
  try {
    if (kind === 'member') {
      await client.addMember('team@example.com', address);
    } else {
      await client.addMember(address, 'user-001@example.com');
    }
    return true;
  } catch (e) {
    if (e instanceof GcpCoreError && e.code === 'INVALID_REQUEST') return false;
    throw e;
  }
}

function requestAccepts(address: string): boolean {
  return createRequestBodySchema.safeParse({
    requestType: 'grant',
    groupId: 'g',
    justification: 'long enough text',
    targetEmail: address,
  }).success;
}

function configAccepts(groupEmail: string): boolean {
  const r = readLookerCoreAdminConfig(
    {
      shadowMode: true,
      providers: {
        cloudIdentity: { mode: 'google' },
        directory: { mode: 'gcp-core' },
      },
      tiers: { viewer: {} },
      environments: [
        {
          id: 'env-a',
          lookerBaseUrl: 'https://looker-a.example.test',
          authentication: 'google-oauth',
        },
      ],
      governance: {
        defaultApprovers: ['approver@example.com'],
        managedGroups: [
          {
            env: 'env-a',
            domain: 'domain-alpha',
            roleTier: 'viewer',
            groupEmail,
            managerEmail: 'manager@example.com',
          },
        ],
      },
    },
    { production: false },
  );
  if (!r.configured) throw new Error('not configured');
  return !!r.config;
}

// Every printable ASCII character inside, at the start and at the end of the local part, and in the domain, plus
// the forms the suite's format names (long local part, upper case, IAM prefix).
const PRINTABLE = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
);
const CANDIDATES = [
  ...PRINTABLE.flatMap(c => [
    `a${c}b@example.com`,
    `${c}ab@example.com`,
    `ab${c}@example.com`,
    `ab@a${c}b.example.com`,
  ]),
  `${'a'.repeat(64)}@example.com`,
  `${'a'.repeat(65)}@example.com`,
  'Jo.Doe+Tag_1@Example.COM',
  'user:jo@example.com',
  "o'reilly@example.com",
];

describe('e-mail format: the plugin never accepts what gcp-core Cloud Identity refuses', () => {
  it('sanity: the stub lets the client write a plain address, and the client refuses a quote', async () => {
    expect(await clientAccepts('member', 'user-001@example.com')).toBe(true);
    expect(await clientAccepts('member', "o'reilly@example.com")).toBe(false);
    expect(configAccepts('looker-alpha-viewers@example.com')).toBe(true);
  });

  it.each(CANDIDATES)(
    'request target %p accepted at creation is accepted by the client',
    async address => {
      // Accepted at creation implies accepted by the client (a refused address proves nothing here).
      const accepted = requestAccepts(address)
        ? await clientAccepts('member', address)
        : true;
      expect(accepted).toBe(true);
    },
  );

  it.each(CANDIDATES)(
    'group e-mail %p accepted at start is accepted by the client',
    async address => {
      const accepted = configAccepts(address)
        ? await clientAccepts('group', address)
        : true;
      expect(accepted).toBe(true);
    },
  );

  it('accepts the common forms (the check is not vacuous)', () => {
    for (const a of [
      'user-001@example.com',
      'jo.doe+tag_1@example.com',
      `${'a'.repeat(64)}@example.com`,
    ]) {
      expect(requestAccepts(a)).toBe(true);
      expect(configAccepts(a)).toBe(true);
    }
  });
});
