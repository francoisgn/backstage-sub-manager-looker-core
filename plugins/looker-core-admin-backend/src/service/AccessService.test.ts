import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { createSimulatedCloudIdentityGroupsClient } from '@belayline/backstage-plugin-gcp-core-node';
import {
  readLookerCoreAdminConfig,
  type LookerCoreAdminConfig,
} from '@belayline/backstage-plugin-looker-core-admin-common';
import type { Knex } from 'knex';
import { createLookerAuditLog } from '../database/auditLog';
import { LookerStore } from '../database/LookerStore';
import { LOOKER_TABLES, migrateLatest } from '../database/migrations';
import { AccessError, AccessService } from './AccessService';
import { createMembershipWriter } from './membershipWriter';

jest.setTimeout(60_000);
const databases = TestDatabases.create({ ids: ['POSTGRES_16'] });

const VIEW = 'env-a:looker-alpha-viewers@example.com';
const DEV = 'env-a:looker-alpha-developers@example.com';

function config(shadowMode: boolean): LookerCoreAdminConfig {
  const r = readLookerCoreAdminConfig(
    {
      shadowMode,
      environments: [
        { id: 'env-a', lookerBaseUrl: 'https://looker-a.example.test' },
      ],
      tiers: { viewer: {}, developer: {} },
      governance: {
        defaultApprovers: ['approver@example.com'],
        managedGroups: [
          {
            env: 'env-a',
            domain: 'domain-alpha',
            roleTier: 'viewer',
            groupEmail: 'looker-alpha-viewers@example.com',
            managerEmail: 'manager@example.com',
            preApproved: true,
            seatCap: 1,
          },
          {
            env: 'env-a',
            domain: 'domain-alpha',
            roleTier: 'developer',
            groupEmail: 'looker-alpha-developers@example.com',
            managerEmail: 'manager@example.com',
          },
        ],
      },
    },
    { production: false },
  );
  if (!r.configured || !r.config) throw new Error(JSON.stringify(r));
  return r.config;
}

describe.each(databases.eachSupportedId())(
  'AccessService on %p',
  databaseId => {
    let knex: Knex;
    beforeAll(async () => {
      knex = await databases.init(databaseId);
      await migrateLatest(knex);
    });

    async function setup(
      opts: { shadowMode?: boolean; inactive?: string[] } = {},
    ) {
      for (const t of [
        LOOKER_TABLES.memberships,
        LOOKER_TABLES.requests,
        LOOKER_TABLES.groups,
        LOOKER_TABLES.audit,
      ]) {
        await knex(t).del();
      }
      const cfg = config(opts.shadowMode ?? false);
      const store = new LookerStore(knex);
      await store.syncManagedGroups(cfg.governance.managedGroups);
      const groups = createSimulatedCloudIdentityGroupsClient({
        'looker-alpha-viewers@example.com': [],
        'looker-alpha-developers@example.com': [],
      });
      const audit = createLookerAuditLog(knex);
      const writer = createMembershipWriter({
        groupsClient: groups,
        audit,
        logger: mockServices.logger.mock(),
        shadowModeFor: env =>
          cfg.environments.find(e => e.id === env)!.shadowMode,
        getGroup: id => store.getGroup(id),
      });
      let clock = Date.parse('2026-01-10T00:00:00.000Z');
      const service = new AccessService({
        store,
        audit,
        writer,
        config: cfg,
        isActive: async email => !(opts.inactive ?? []).includes(email),
        logger: mockServices.logger.mock(),
        now: () => new Date((clock += 1000)),
      });
      const requestAudit = async () =>
        (
          await knex(LOOKER_TABLES.audit)
            .where('action', 'like', 'looker.request.%')
            .orderBy('id')
        ).map(r => [r.action, r.target, r.details_json.status]);
      return { service, store, groups, audit, requestAudit };
    }

    const grant = (target: string, groupId = VIEW) => ({
      requestType: 'grant' as const,
      groupId,
      targetEmail: target,
      justification: 'Quarterly dashboards',
    });

    it('provisions a pre-approved request with a free seat, and audits it', async () => {
      const h = await setup();
      const r = await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com'),
      );
      expect(r.status).toBe('provisioned');
      expect(
        h.groups.state
          .get('looker-alpha-viewers@example.com')
          ?.has('user-001@example.com'),
      ).toBe(true);
      expect(await h.store.getSeat(VIEW, 'user-001@example.com')).toEqual(
        expect.objectContaining({ status: 'active', requestId: r.id }),
      );
      expect(await h.requestAudit()).toEqual([
        ['looker.request.create', 'user-001@example.com', 'approved'],
        ['looker.request.provision', 'user-001@example.com', 'provisioned'],
      ]);
    });

    it('in shadow mode, approves without writing and keeps the seat reserved', async () => {
      const h = await setup({ shadowMode: true });
      const r = await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com'),
      );
      expect(r.status).toBe('approved');
      expect(h.groups.state.get('looker-alpha-viewers@example.com')?.size).toBe(
        0,
      );
      const rows = await knex(LOOKER_TABLES.audit).where(
        'action',
        'looker.membership.add',
      );
      expect(rows.map(x => [x.dry_run, x.details_json.outcome])).toEqual([
        [true, 'shadow_skip'],
      ]);
      // The approved request holds the only seat: the next one queues.
      const next = await h.service.createRequest(
        'user-002@example.com',
        grant('user-002@example.com'),
      );
      expect([next.status, next.queuePosition]).toEqual(['queued', 1]);
    });

    it('queues when the group is full, then promotes the first queued request when a seat frees', async () => {
      const h = await setup();
      await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com'),
      );
      const q2 = await h.service.createRequest(
        'user-002@example.com',
        grant('user-002@example.com'),
      );
      const q3 = await h.service.createRequest(
        'user-003@example.com',
        grant('user-003@example.com'),
      );
      expect([
        q2.status,
        q2.queuePosition,
        q3.status,
        q3.queuePosition,
      ]).toEqual(['queued', 1, 'queued', 2]);

      const revoke = await h.service.createRequest('user-001@example.com', {
        requestType: 'revoke',
        groupId: VIEW,
        justification: 'No longer needed',
      });
      expect(revoke.status).toBe('revoked');
      expect((await h.store.getRequest(q2.id))!.status).toBe('provisioned');
      expect(await h.store.getRequest(q3.id)).toEqual(
        expect.objectContaining({ status: 'queued', queuePosition: 1 }),
      );
      expect(h.groups.state.get('looker-alpha-viewers@example.com')).toEqual(
        new Set(['user-002@example.com']),
      );
    });

    it('routes a developer request to approval, and only an eligible approver decides it', async () => {
      const h = await setup();
      const r = await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com', DEV),
      );
      expect(r.status).toBe('pending_approval');
      // Developer tier: the manager may not approve by default; the requester never.
      for (const actor of ['manager@example.com', 'user-001@example.com']) {
        await expect(
          h.service.approve(r.id, actor, {}, { isAdmin: false }),
        ).rejects.toMatchObject({
          code: 'NOT_AN_APPROVER',
          status: 403,
        });
      }
      await expect(
        h.service.approve(r.id, 'user-001@example.com', {}, { isAdmin: true }),
      ).rejects.toMatchObject({
        code: 'NOT_AN_APPROVER',
      });
      const approved = await h.service.approve(
        r.id,
        'Approver@Example.com',
        { comment: 'ok' },
        { isAdmin: false },
      );
      expect(approved.status).toBe('provisioned');
      expect(approved.approverEmail).toBe('approver@example.com');
      await expect(
        h.service.approve(r.id, 'approver@example.com', {}, { isAdmin: false }),
      ).rejects.toMatchObject({ code: 'NOT_PENDING', status: 409 });
    });

    it('rejects with a mandatory reason', async () => {
      const h = await setup();
      const r = await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com', DEV),
      );
      await expect(
        h.service.reject(r.id, 'approver@example.com', '  ', {
          isAdmin: false,
        }),
      ).rejects.toMatchObject({
        status: 400,
      });
      const rejected = await h.service.reject(
        r.id,
        'approver@example.com',
        'No budget',
        { isAdmin: false },
      );
      expect([rejected.status, rejected.decisionReason]).toEqual([
        'rejected',
        'No budget',
      ]);
      expect(await h.requestAudit()).toEqual([
        ['looker.request.create', 'user-001@example.com', 'pending_approval'],
        ['looker.request.reject', 'user-001@example.com', 'rejected'],
      ]);
    });

    it('keeps a request approved when Cloud Identity fails, audits it, and provisions it on retry', async () => {
      const h = await setup();
      const add = jest
        .spyOn(h.groups, 'addMember')
        .mockRejectedValueOnce(new Error('upstream down'));
      const r = await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com'),
      );
      expect(r.status).toBe('approved');
      const failed = await knex(LOOKER_TABLES.audit).where(
        'action',
        'looker.membership.add',
      );
      expect(failed.map(x => x.details_json.outcome)).toEqual(['failed']);
      expect(await h.service.retryApproved()).toEqual([r.id]);
      expect((await h.store.getRequest(r.id))!.status).toBe('provisioned');
      expect(add).toHaveBeenCalledTimes(2);
    });

    it('refuses a duplicate and a member, with the policy reason', async () => {
      const h = await setup();
      await h.service.createRequest(
        'user-001@example.com',
        grant('user-001@example.com', DEV),
      );
      await expect(
        h.service.createRequest(
          'user-001@example.com',
          grant('user-001@example.com', DEV),
        ),
      ).rejects.toMatchObject({ code: 'DUPLICATE_REQUEST', status: 409 });
      await h.service.createRequest(
        'user-002@example.com',
        grant('user-002@example.com'),
      );
      await expect(
        h.service.createRequest(
          'user-002@example.com',
          grant('user-002@example.com'),
        ),
      ).rejects.toMatchObject({ code: 'ALREADY_MEMBER', status: 409 });
      await expect(
        h.service.createRequest(
          'user-002@example.com',
          grant('user-002@example.com', 'env-a:nope@example.com'),
        ),
      ).rejects.toMatchObject({ code: 'UNKNOWN_GROUP', status: 404 });
    });

    it('lets only one of two concurrent identical requests through', async () => {
      const h = await setup();
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () =>
          h.service.createRequest(
            'user-001@example.com',
            grant('user-001@example.com', DEV),
          ),
        ),
      );
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results.filter(x => x.status === 'rejected')) {
        expect((r as PromiseRejectedResult).reason).toBeInstanceOf(AccessError);
        expect((r as PromiseRejectedResult).reason).toMatchObject({
          code: 'DUPLICATE_REQUEST',
        });
      }
    });

    it('never gives the last seat twice, nor a queue position twice, under concurrent requests', async () => {
      const h = await setup();
      const users = [
        'user-001',
        'user-002',
        'user-003',
        'user-004',
        'user-005',
      ].map(u => `${u}@example.com`);
      const results = await Promise.all(
        users.map(u => h.service.createRequest(u, grant(u))),
      );
      expect(results.filter(r => r.status === 'provisioned')).toHaveLength(1);
      const queued = await h.store.listRequests({ statuses: ['queued'] });
      expect(queued.map(r => r.queuePosition)).toEqual([1, 2, 3, 4]);
      expect(h.groups.state.get('looker-alpha-viewers@example.com')?.size).toBe(
        1,
      );
    });

    describe('replacement', () => {
      async function withMember() {
        const h = await setup();
        await h.service.createRequest(
          'user-001@example.com',
          grant('user-001@example.com'),
        );
        return h;
      }
      const body = {
        groupId: VIEW,
        outgoingUserEmail: 'user-001@example.com',
        incomingUserEmail: 'user-002@example.com',
        reason: 'Team change',
      };

      it('adds the incoming user, then removes the outgoing one, in the same seat', async () => {
        const h = await withMember();
        const add = jest.spyOn(h.groups, 'addMember');
        const remove = jest.spyOn(h.groups, 'removeMember');
        const r = await h.service.replace('manager@example.com', body, {
          isAdmin: false,
        });
        expect(r.status).toBe('provisioned');
        expect(add.mock.invocationCallOrder[0]).toBeLessThan(
          remove.mock.invocationCallOrder[0],
        );
        expect(h.groups.state.get('looker-alpha-viewers@example.com')).toEqual(
          new Set(['user-002@example.com']),
        );
        expect(
          await h.store.getSeat(VIEW, 'user-001@example.com'),
        ).toBeUndefined();
        expect(
          await h.store.getSeat(VIEW, 'user-002@example.com'),
        ).toBeDefined();
      });

      it('keeps the incoming user seated and flags the outgoing removal when it fails', async () => {
        const h = await withMember();
        jest
          .spyOn(h.groups, 'removeMember')
          .mockRejectedValueOnce(new Error('upstream down'));
        const r = await h.service.replace('manager@example.com', body, {
          isAdmin: false,
        });
        expect(r.status).toBe('provisioned');
        expect(
          await h.store.getSeat(VIEW, 'user-002@example.com'),
        ).toBeDefined();
        const flag = await knex(LOOKER_TABLES.audit).where(
          'action',
          'looker.replacement.remove_failed',
        );
        expect(flag.map(x => x.target)).toEqual(['user-001@example.com']);
      });

      it.each([
        ['a non-manager', 'user-009@example.com', {}, 'NOT_ALLOWED'],
        [
          'an inactive incoming user',
          'manager@example.com',
          { inactive: ['user-002@example.com'] },
          'INCOMING_INACTIVE',
        ],
      ])('refuses %s', async (_n, actor, opts, code) => {
        const h = await setup(opts);
        await h.service.createRequest(
          'user-001@example.com',
          grant('user-001@example.com'),
        );
        await expect(
          h.service.replace(actor, body, { isAdmin: false }),
        ).rejects.toMatchObject({ code });
      });
    });
  },
);
