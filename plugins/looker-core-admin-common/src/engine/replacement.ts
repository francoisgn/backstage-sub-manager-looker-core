import { normalizeEmail } from '../model/types';
import type { ManagedGroup } from '../model/types';

/**
 * Inputs of an atomic replacement (spec §4.1 `looker-core:access:replace-user`).
 *
 * @public
 */
export interface ReplacementInput {
  requesterEmail: string;
  requesterIsAdmin: boolean;
  group: ManagedGroup;
  groupMembers: readonly string[];
  outgoingEmail: string;
  incomingEmail: string;
  /** Whether the directory reports the incoming user as active. */
  incomingActive: boolean;
}

/** @public */
export type ReplacementRefusal =
  | 'GROUP_INACTIVE'
  | 'NOT_ALLOWED'
  | 'SAME_USER'
  | 'NOT_A_MEMBER'
  | 'ALREADY_MEMBER'
  | 'INCOMING_INACTIVE';

/** @public */
export interface MembershipOperation {
  op: 'add' | 'remove';
  groupId: string;
  email: string;
}

/** @public */
export type ReplacementPlan =
  | { ok: true; operations: MembershipOperation[] }
  | { ok: false; reason: ReplacementRefusal };

/**
 * Plans a seat swap inside one managed group: add the incoming user first, then remove the outgoing one, so the team
 * never loses the seat and the waitlist is not involved (the seat count is unchanged). Only the group manager or an
 * admin may replace.
 *
 * @public
 */
export function planReplacement(input: ReplacementInput): ReplacementPlan {
  const { group } = input;
  if (!group.active) return { ok: false, reason: 'GROUP_INACTIVE' };
  const requester = normalizeEmail(input.requesterEmail);
  const isManager =
    group.managerEmail !== undefined &&
    normalizeEmail(group.managerEmail) === requester;
  if (!input.requesterIsAdmin && !isManager)
    return { ok: false, reason: 'NOT_ALLOWED' };
  const outgoing = normalizeEmail(input.outgoingEmail);
  const incoming = normalizeEmail(input.incomingEmail);
  if (outgoing === incoming) return { ok: false, reason: 'SAME_USER' };
  const members = new Set(input.groupMembers.map(normalizeEmail));
  if (!members.has(outgoing)) return { ok: false, reason: 'NOT_A_MEMBER' };
  if (members.has(incoming)) return { ok: false, reason: 'ALREADY_MEMBER' };
  if (!input.incomingActive) return { ok: false, reason: 'INCOMING_INACTIVE' };
  return {
    ok: true,
    operations: [
      { op: 'add', groupId: group.id, email: incoming },
      { op: 'remove', groupId: group.id, email: outgoing },
    ],
  };
}
