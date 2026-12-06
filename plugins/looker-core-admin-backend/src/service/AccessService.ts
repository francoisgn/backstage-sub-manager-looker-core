import type { LoggerService } from '@backstage/backend-plugin-api';
import type { AuditLog } from '@belayline/backstage-plugin-gcp-core-node';
import {
  approversFor,
  computeQueuePositions,
  decideRequest,
  normalizeEmail,
  planPromotions,
  planReplacement,
  seatAvailability,
  type CreateRequestBody,
  type LookerCoreAdminConfig,
  type ManagedGroup,
  type ReplacementBody,
  type SeatState,
  type TierPolicy,
} from '@belayline/backstage-plugin-looker-core-admin-common';
import type { LookerStore, StoredRequest } from '../database/LookerStore';
import type { MembershipWriter } from './membershipWriter';

/** HTTP status of each refusal code (spec §5.2 error envelope). */
const STATUS: Record<string, number> = {
  UNKNOWN_GROUP: 404,
  NOT_FOUND: 404,
  REASON_REQUIRED: 400,
  SAME_USER: 400,
  NOT_AN_APPROVER: 403,
  NOT_ALLOWED: 403,
};

/**
 * A refused access operation: `code` is the policy reason (e.g. `DUPLICATE_REQUEST`), `status` its HTTP status.
 * The message never carries a token or a directory payload.
 *
 * @public
 */
export class AccessError extends Error {
  readonly name = 'AccessError';
  readonly status: number;
  constructor(readonly code: string, message?: string) {
    super(message ?? code);
    this.status = STATUS[code] ?? 409;
  }
}

/** @public */
export interface AccessServiceOptions {
  store: LookerStore;
  audit: AuditLog;
  writer: MembershipWriter;
  config: LookerCoreAdminConfig;
  /** Directory status of a user; anything but `true` (inactive, unknown) counts as not active. */
  isActive: (email: string) => Promise<boolean | undefined>;
  logger: LoggerService;
  now?: () => Date;
}

/** @public */
export interface ActorContext {
  /** Holds `looker.core.admin.*` (decided by the router through the permission framework). */
  isAdmin: boolean;
}

/** Statuses of a grant that is still open on its group (blocks a duplicate). */
const OPEN = ['pending_approval', 'queued', 'approved'] as const;

/**
 * The access workflow of spec §3.3–§3.4 and §4.1: requests, approvals, the FIFO waitlist, self-revocation and
 * replacements. Every decision that reads then writes seats or the queue runs in one transaction holding the group
 * and tier advisory locks, so two concurrent requests never take the same seat. Cloud Identity writes go through the
 * membership writer (shadow mode, audit), after the decision commits: a write that is skipped (shadow mode) or that
 * fails leaves the request `approved`, which keeps its seat reserved until `retryApproved()` provisions it.
 *
 * @public
 */
export class AccessService {
  private readonly now: () => Date;

  constructor(private readonly o: AccessServiceOptions) {
    this.now = o.now ?? (() => new Date());
  }

  // --- Requests ---

  async createRequest(
    actorEmail: string,
    body: CreateRequestBody,
    ctx: ActorContext = { isAdmin: false },
  ): Promise<StoredRequest> {
    const actor = normalizeEmail(actorEmail);
    const target = normalizeEmail(body.targetEmail ?? actor);
    if (body.requestType === 'revoke') {
      return this.createRevoke(actor, target, body, ctx);
    }
    const created = await this.o.store.transaction(async tx => {
      const { group, tier } = await this.lockedGroup(tx, body.groupId);
      const state = tier ? await this.seatState(tx, tier) : undefined;
      const seats = group ? await tx.listSeats({ groupId: group.id }) : [];
      const open = group
        ? await tx.listRequests({ statuses: OPEN, groupIds: [group.id] })
        : [];
      const decision = decideRequest({
        targetEmail: target,
        requesterEmail: actor,
        group,
        tier,
        preApprovedDomains: this.o.config.governance.preApprovedDomains,
        defaultApprovers: this.o.config.governance.defaultApprovers,
        groupMembers: seats.map(s => s.userEmail),
        openRequestTargets: open
          .filter(r => r.requestType === 'grant')
          .map(r => r.targetEmail),
        seatAvailable:
          !!group && !!state && seatAvailability(state, group.id).available,
      });
      if (decision.outcome === 'refuse') throw new AccessError(decision.reason);
      const at = this.iso();
      let status: StoredRequest['status'] = 'pending_approval';
      if (decision.outcome === 'provision') status = 'approved';
      else if (decision.outcome === 'queue') status = 'queued';
      const request = await tx.insertRequest({
        requestType: 'grant',
        requesterEmail: actor,
        targetEmail: target,
        groupId: group!.id,
        justification: body.justification,
        ticketRef: body.ticketRef,
        status,
        createdAt: at,
        ...(status === 'approved' ? { decidedAt: at } : {}),
      });
      if (status === 'queued') await this.renumberQueue(tx, tier!);
      return request;
    });
    await this.auditRequest('create', actor, created);
    if (created.status === 'approved') await this.provision(created, actor);
    return this.reload(created.id);
  }

  async approve(
    id: string,
    actorEmail: string,
    body: { comment?: string },
    ctx: ActorContext,
  ): Promise<StoredRequest> {
    const actor = normalizeEmail(actorEmail);
    const decided = await this.o.store.transaction(async tx => {
      const { request, group, tier } = await this.decidable(tx, id, actor, ctx);
      const state = await this.seatState(tx, tier);
      const free = seatAvailability(state, group.id).available;
      const r = await tx.transitionRequest(id, ['pending_approval'], {
        status: free ? 'approved' : 'queued',
        approverEmail: actor,
        decisionReason: body.comment,
        decidedAt: this.iso(),
      });
      if (!free) await this.renumberQueue(tx, tier);
      return r ?? request;
    });
    await this.auditRequest('approve', actor, decided, body.comment);
    if (decided.status === 'approved') await this.provision(decided, actor);
    return this.reload(id);
  }

  async reject(
    id: string,
    actorEmail: string,
    reason: string,
    ctx: ActorContext,
  ): Promise<StoredRequest> {
    const actor = normalizeEmail(actorEmail);
    const why = reason.trim();
    if (!why)
      throw new AccessError('REASON_REQUIRED', 'A rejection needs a reason');
    const rejected = await this.o.store.transaction(async tx => {
      await this.decidable(tx, id, actor, ctx);
      return tx.transitionRequest(id, ['pending_approval'], {
        status: 'rejected',
        approverEmail: actor,
        decisionReason: why,
        decidedAt: this.iso(),
      });
    });
    await this.auditRequest('reject', actor, rejected, why);
    return rejected;
  }

  // --- Replacement (spec §4.1 replace-user) ---

  async replace(
    actorEmail: string,
    body: ReplacementBody,
    ctx: ActorContext,
  ): Promise<StoredRequest> {
    const actor = normalizeEmail(actorEmail);
    const incoming = normalizeEmail(body.incomingUserEmail);
    const outgoing = normalizeEmail(body.outgoingUserEmail);
    // Directory call outside the locks; an unknown status is not active.
    const incomingActive = (await this.o.isActive(incoming)) === true;
    const created = await this.o.store.transaction(async tx => {
      const { group } = await this.lockedGroup(tx, body.groupId);
      if (!group) throw new AccessError('UNKNOWN_GROUP');
      const seats = await tx.listSeats({ groupId: group.id });
      const plan = planReplacement({
        requesterEmail: actor,
        requesterIsAdmin: ctx.isAdmin,
        group,
        groupMembers: seats.map(s => s.userEmail),
        outgoingEmail: outgoing,
        incomingEmail: incoming,
        incomingActive,
      });
      if (!plan.ok) throw new AccessError(plan.reason);
      const at = this.iso();
      return tx.insertRequest({
        requestType: 'replace',
        requesterEmail: actor,
        targetEmail: incoming,
        replacedEmail: outgoing,
        groupId: group.id,
        justification: body.reason,
        ticketRef: body.ticketRef,
        status: 'approved',
        createdAt: at,
        decidedAt: at,
      });
    });
    await this.auditRequest('create', actor, created, body.reason);
    await this.executeReplacement(created, actor);
    return this.reload(created.id);
  }

  // --- Jobs ---

  /**
   * Retries every `approved` request whose Cloud Identity write did not happen (shadow mode turned off, or an
   * upstream failure). Returns the ids that are now done (provisioned or revoked).
   */
  async retryApproved(actor = 'system:retry'): Promise<string[]> {
    const done: string[] = [];
    for (const r of await this.o.store.listRequests({
      statuses: ['approved'],
    })) {
      let after: StoredRequest;
      if (r.requestType === 'grant') after = await this.provision(r, actor);
      else if (r.requestType === 'revoke')
        after = await this.executeRevoke(r, actor);
      else after = await this.executeReplacement(r, actor);
      if (after.status !== 'approved') done.push(r.id);
    }
    return done;
  }

  /** Promotes the queued requests that now have a seat (FIFO, spec §3.4), then provisions them. */
  async promoteQueued(
    tierId: string,
    actor = 'system:queue',
  ): Promise<string[]> {
    const tier = this.o.config.tiers[tierId];
    if (!tier) return [];
    const promoted = await this.o.store.transaction(async tx => {
      await tx.lockTier(tier.id);
      const ids = planPromotions(await this.seatState(tx, tier));
      const out: StoredRequest[] = [];
      for (const id of ids) {
        out.push(
          await tx.transitionRequest(id, ['queued'], {
            status: 'approved',
            queuePosition: null,
            decidedAt: this.iso(),
          }),
        );
      }
      if (out.length) await this.renumberQueue(tx, tier);
      return out;
    });
    for (const r of promoted) {
      await this.auditRequest('promote', actor, r);
      await this.provision(r, actor);
    }
    return promoted.map(r => r.id);
  }

  // --- Internals ---

  private async createRevoke(
    actor: string,
    target: string,
    body: CreateRequestBody,
    ctx: ActorContext,
  ): Promise<StoredRequest> {
    const created = await this.o.store.transaction(async tx => {
      const { group } = await this.lockedGroup(tx, body.groupId);
      if (!group) throw new AccessError('UNKNOWN_GROUP');
      const isManager =
        !!group.managerEmail && normalizeEmail(group.managerEmail) === actor;
      if (target !== actor && !ctx.isAdmin && !isManager) {
        throw new AccessError(
          'NOT_ALLOWED',
          'Only the user, the group manager or an admin may revoke a seat',
        );
      }
      if (!(await tx.getSeat(group.id, target)))
        throw new AccessError('NOT_A_MEMBER');
      const pending = await tx.listRequests({
        statuses: ['approved'],
        groupIds: [group.id],
        targetEmail: target,
      });
      if (pending.some(r => r.requestType === 'revoke'))
        throw new AccessError('DUPLICATE_REQUEST');
      const at = this.iso();
      return tx.insertRequest({
        requestType: 'revoke',
        requesterEmail: actor,
        targetEmail: target,
        groupId: group.id,
        justification: body.justification,
        ticketRef: body.ticketRef,
        status: 'approved',
        createdAt: at,
        decidedAt: at,
      });
    });
    await this.auditRequest('create', actor, created);
    await this.executeRevoke(created, actor);
    return this.reload(created.id);
  }

  /** Loads a request for a decision, under its locks: it must exist, be pending, and the actor must be eligible. */
  private async decidable(
    tx: LookerStore,
    id: string,
    actor: string,
    ctx: ActorContext,
  ): Promise<{
    request: StoredRequest;
    group: ManagedGroup;
    tier: TierPolicy;
  }> {
    const first = await tx.getRequest(id);
    if (!first) throw new AccessError('NOT_FOUND', 'Unknown request');
    const { group, tier } = await this.lockedGroup(tx, first.groupId);
    if (!group || !tier) throw new AccessError('UNKNOWN_GROUP');
    const request = (await tx.getRequest(id))!;
    // No self-approval, whatever the actor's role.
    const self =
      actor === request.requesterEmail || actor === request.targetEmail;
    const eligible =
      ctx.isAdmin ||
      approversFor({
        group,
        tier,
        defaultApprovers: this.o.config.governance.defaultApprovers,
        requesterEmail: request.requesterEmail,
        targetEmail: request.targetEmail,
      }).includes(actor);
    if (self || !eligible) {
      throw new AccessError(
        'NOT_AN_APPROVER',
        'You may not decide this request',
      );
    }
    if (request.status !== 'pending_approval') {
      throw new AccessError('NOT_PENDING', `The request is ${request.status}`);
    }
    return { request, group, tier };
  }

  /** The group and its tier, with their locks taken (group, then tier) when they exist. */
  private async lockedGroup(tx: LookerStore, groupId: string) {
    const group = await tx.getGroup(groupId);
    const tier = group ? this.o.config.tiers[group.roleTier] : undefined;
    if (group) await tx.lockGroup(group.id);
    if (tier) await tx.lockTier(tier.id);
    return { group, tier };
  }

  /**
   * Seats of a tier for the queue engine: held seats plus approved grants not yet written (shadow mode, failed
   * write), which keep their seat reserved.
   */
  private async seatState(
    tx: LookerStore,
    tier: TierPolicy,
  ): Promise<SeatState> {
    const groups = (await tx.listGroups({ activeOnly: true })).filter(
      g => g.roleTier === tier.id,
    );
    const groupIds = groups.map(g => g.id);
    const seats = groupIds.length
      ? (await tx.listSeats({})).filter(s => groupIds.includes(s.groupId))
      : [];
    const requests = groupIds.length
      ? await tx.listRequests({ statuses: ['approved', 'queued'], groupIds })
      : [];
    return {
      groups: groups.map(g => ({
        id: g.id,
        tierId: g.roleTier,
        seatCap: g.seatCap,
      })),
      tierCaps: { [tier.id]: tier.globalSeatCap },
      activeSeats: [
        ...seats,
        ...requests.filter(
          r => r.status === 'approved' && r.requestType === 'grant',
        ),
      ].map(s => ({ groupId: s.groupId })),
      queue: requests
        .filter(r => r.status === 'queued')
        .map(r => ({
          requestId: r.id,
          groupId: r.groupId,
          createdAt: r.createdAt,
        })),
    };
  }

  /** Rewrites the queue position of every queued request of the tier (1-based per group, FIFO). */
  private async renumberQueue(tx: LookerStore, tier: TierPolicy) {
    const { queue } = await this.seatState(tx, tier);
    const positions = computeQueuePositions(queue);
    for (const q of queue) {
      await tx.transitionRequest(q.requestId, ['queued'], {
        queuePosition: positions[q.requestId],
      });
    }
  }

  /** Writes an approved grant to Cloud Identity and records the seat; a skipped or failed write keeps it approved. */
  private async provision(
    request: StoredRequest,
    actor: string,
  ): Promise<StoredRequest> {
    if (!(await this.write('add', request, request.targetEmail, actor)))
      return request;
    const done = await this.o.store.transaction(async tx => {
      await this.seat(tx, request);
      return tx.transitionRequest(request.id, ['approved'], {
        status: 'provisioned',
        provisionedAt: this.iso(),
      });
    });
    await this.auditRequest('provision', actor, done);
    return done;
  }

  private async executeRevoke(
    request: StoredRequest,
    actor: string,
  ): Promise<StoredRequest> {
    if (!(await this.write('remove', request, request.targetEmail, actor)))
      return request;
    const done = await this.o.store.transaction(async tx => {
      const seat = await tx.getSeat(request.groupId, request.targetEmail);
      if (seat) await tx.updateMembership(seat.id, { status: 'reclaimed' });
      return tx.transitionRequest(request.id, ['approved'], {
        status: 'revoked',
      });
    });
    await this.auditRequest('revoke', actor, done);
    const group = await this.o.store.getGroup(request.groupId);
    if (group) await this.promoteQueued(group.roleTier);
    return done;
  }

  /** Adds the incoming user first, then removes the outgoing one: the team never loses the seat. */
  private async executeReplacement(
    request: StoredRequest,
    actor: string,
  ): Promise<StoredRequest> {
    if (!(await this.write('add', request, request.targetEmail, actor)))
      return request;
    const outgoing = request.replacedEmail!;
    const done = await this.o.store.transaction(async tx => {
      await this.seat(tx, request);
      return tx.transitionRequest(request.id, ['approved'], {
        status: 'provisioned',
        provisionedAt: this.iso(),
      });
    });
    await this.auditRequest('provision', actor, done);
    let removed = false;
    try {
      removed = (
        await this.o.writer.remove({
          groupId: request.groupId,
          email: outgoing,
          actor,
          reason: request.justification,
          ticketRef: request.ticketRef,
          details: { requestId: request.id },
        })
      ).executed;
    } catch (e) {
      this.o.logger.warn(
        `Replacement ${
          request.id
        }: removing the outgoing user failed (${errorName(
          e,
        )}); flagged for follow-up`,
      );
      await this.o.audit.append({
        actor,
        action: 'looker.replacement.remove_failed',
        target: outgoing,
        reason: request.justification,
        ticketRef: request.ticketRef,
        dryRun: false,
        details: { groupId: request.groupId, requestId: request.id },
      });
    }
    if (removed) {
      const seat = await this.o.store.getSeat(request.groupId, outgoing);
      if (seat)
        await this.o.store.updateMembership(seat.id, { status: 'reclaimed' });
    }
    return done;
  }

  /** One Cloud Identity write; `false` when skipped (shadow mode) or failed (the writer audited the failure). */
  private async write(
    kind: 'add' | 'remove',
    request: StoredRequest,
    email: string,
    actor: string,
  ): Promise<boolean> {
    try {
      const op = {
        groupId: request.groupId,
        email,
        actor,
        reason: request.justification,
        ticketRef: request.ticketRef,
        details: { requestId: request.id },
      };
      const r = await (kind === 'add'
        ? this.o.writer.add(op)
        : this.o.writer.remove(op));
      return r.executed;
    } catch (e) {
      this.o.logger.warn(
        `Request ${request.id}: Cloud Identity ${kind} failed (${errorName(
          e,
        )}); it stays approved for a retry`,
      );
      return false;
    }
  }

  /** Records the seat of a request's target, unless one is already held (a sync may have recorded it). */
  private async seat(tx: LookerStore, request: StoredRequest) {
    if (await tx.getSeat(request.groupId, request.targetEmail)) return;
    const group = await tx.getGroup(request.groupId);
    await tx.insertMembership({
      userEmail: request.targetEmail,
      groupId: request.groupId,
      requestId: request.id,
      effectiveTier: group?.roleTier,
      source: 'portal',
      provisionedAt: this.iso(),
      status: 'active',
    });
  }

  private async auditRequest(
    verb: string,
    actor: string,
    r: StoredRequest,
    reason?: string,
  ) {
    await this.o.audit.append({
      actor,
      action: `looker.request.${verb}`,
      target: r.targetEmail,
      reason: reason ?? r.justification,
      ticketRef: r.ticketRef,
      dryRun: false,
      details: {
        groupId: r.groupId,
        requestId: r.id,
        requestType: r.requestType,
        status: r.status,
        ...(r.replacedEmail ? { replacedEmail: r.replacedEmail } : {}),
      },
    });
  }

  private async reload(id: string): Promise<StoredRequest> {
    return (await this.o.store.getRequest(id))!;
  }

  private iso() {
    return this.now().toISOString();
  }
}

/** The class name of an error, never its message (it may echo an upstream payload). */
function errorName(e: unknown): string {
  return e instanceof Error ? e.name : 'unknown error';
}
