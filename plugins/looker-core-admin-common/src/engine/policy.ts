import { normalizeEmail } from '../model/types';
import type { ManagedGroup, TierPolicy } from '../model/types';

/**
 * Inputs of the approval policy (spec §3.3, §4.1 `looker-core:access:request`). All state is passed in.
 *
 * @public
 */
export interface RequestDecisionInput {
  targetEmail: string;
  /** Who files the request; never one of its approvers. */
  requesterEmail: string;
  group: ManagedGroup | undefined;
  tier: TierPolicy | undefined;
  preApprovedDomains: readonly string[];
  defaultApprovers: readonly string[];
  /** Current members of the group. */
  groupMembers: readonly string[];
  /** Targets of the open (pending or queued) requests on the same group. */
  openRequestTargets: readonly string[];
  /** Whether a seat is free now in the group and its tier (queue engine). */
  seatAvailable: boolean;
  /**
   * Whether the requester may grant a seat to someone else without approval: the group manager or an admin. Default
   * false: a request for someone else always goes to the approvers, even on a pre-approved group.
   */
  requesterMayActForOthers?: boolean;
}

/** @public */
export type RefusalReason =
  | 'UNKNOWN_GROUP'
  | 'GROUP_INACTIVE'
  | 'UNKNOWN_TIER'
  | 'ALREADY_MEMBER'
  | 'DUPLICATE_REQUEST'
  | 'NO_APPROVER';

/** @public */
export type RequestDecision =
  | { outcome: 'provision' }
  | { outcome: 'queue' }
  | { outcome: 'pending_approval'; approvers: string[] }
  | { outcome: 'refuse'; reason: RefusalReason };

/**
 * Decides what happens to a grant request (pure). A request is auto-approved only when the group is pre-approved
 * (its own flag or its domain listed) AND its tier does not require approval; it is then provisioned if a seat is free
 * and queued otherwise. Every other request goes to the approvers: the default approvers, plus the group manager when
 * the tier allows manager approval. Neither the requester nor the target is ever an approver (no self-approval).
 * There is no path that approves a request needing approval without an approver.
 *
 * @public
 */
export function decideRequest(input: RequestDecisionInput): RequestDecision {
  const { group, tier } = input;
  if (!group) return { outcome: 'refuse', reason: 'UNKNOWN_GROUP' };
  if (!group.active) return { outcome: 'refuse', reason: 'GROUP_INACTIVE' };
  if (!tier) return { outcome: 'refuse', reason: 'UNKNOWN_TIER' };
  const target = normalizeEmail(input.targetEmail);
  if (input.groupMembers.some(m => normalizeEmail(m) === target)) {
    return { outcome: 'refuse', reason: 'ALREADY_MEMBER' };
  }
  if (input.openRequestTargets.some(m => normalizeEmail(m) === target)) {
    return { outcome: 'refuse', reason: 'DUPLICATE_REQUEST' };
  }
  const preApproved =
    group.preApproved || input.preApprovedDomains.includes(group.domain);
  const forSelf = normalizeEmail(input.requesterEmail) === target;
  if (
    preApproved &&
    !tier.requireApproval &&
    (forSelf || input.requesterMayActForOthers === true)
  ) {
    return input.seatAvailable
      ? { outcome: 'provision' }
      : { outcome: 'queue' };
  }
  const approvers = approversFor({
    group,
    tier,
    defaultApprovers: input.defaultApprovers,
    requesterEmail: input.requesterEmail,
    targetEmail: target,
  });
  if (approvers.length === 0)
    return { outcome: 'refuse', reason: 'NO_APPROVER' };
  return { outcome: 'pending_approval', approvers };
}

/**
 * Who may decide a request on `group`: the default approvers, plus the group manager when the tier allows manager
 * approval, never the requester nor the target (no self-approval). Lowercased, without duplicates.
 *
 * @public
 */
export function approversFor(input: {
  group: ManagedGroup;
  tier: TierPolicy;
  defaultApprovers: readonly string[];
  requesterEmail: string;
  targetEmail: string;
}): string[] {
  const excluded = new Set([
    normalizeEmail(input.targetEmail),
    normalizeEmail(input.requesterEmail),
  ]);
  return [
    ...input.defaultApprovers,
    ...(input.tier.managerCanApprove && input.group.managerEmail
      ? [input.group.managerEmail]
      : []),
  ]
    .map(normalizeEmail)
    .filter(
      (email, index, all) =>
        email !== '' && !excluded.has(email) && all.indexOf(email) === index,
    );
}

/**
 * Whether an account may receive a seat, by its e-mail domain (`lookerCoreAdmin.governance.allowedUserEmailDomains`):
 * an exact, case-insensitive match of the part after the last `@`; no subdomain matching. An empty list allows any
 * domain (the directory check still applies).
 *
 * @public
 */
export function isAllowedUserEmail(
  email: string,
  allowedDomains: readonly string[],
): boolean {
  const e = normalizeEmail(email);
  const at = e.lastIndexOf('@');
  if (at <= 0 || at === e.length - 1) return false;
  if (allowedDomains.length === 0) return true;
  const domain = e.slice(at + 1);
  return allowedDomains.some(d => d.toLowerCase() === domain);
}
