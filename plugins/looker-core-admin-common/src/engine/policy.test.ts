import { decideRequest, RequestDecisionInput } from './policy';
import { group, tier } from './testFixtures';

function input(
  overrides: Partial<RequestDecisionInput> = {},
): RequestDecisionInput {
  return {
    targetEmail: 'user-001@example.com',
    group: group(),
    tier: tier(),
    preApprovedDomains: [],
    defaultApprovers: ['approver@example.com'],
    groupMembers: [],
    openRequestTargets: [],
    seatAvailable: true,
    ...overrides,
  };
}

describe('decideRequest', () => {
  it.each([
    // [name, preApproved group, domain listed, requireApproval, seat free, expected]
    [
      'pre-approved group, no approval needed, seat free',
      true,
      false,
      false,
      true,
      'provision',
    ],
    [
      'pre-approved group, no approval needed, cap reached',
      true,
      false,
      false,
      false,
      'queue',
    ],
    [
      'pre-approved domain, no approval needed, seat free',
      false,
      true,
      false,
      true,
      'provision',
    ],
    [
      'pre-approved domain, no approval needed, cap reached',
      false,
      true,
      false,
      false,
      'queue',
    ],
    [
      'pre-approved, tier requires approval, seat free',
      true,
      true,
      true,
      true,
      'pending_approval',
    ],
    [
      'pre-approved, tier requires approval, cap reached',
      true,
      true,
      true,
      false,
      'pending_approval',
    ],
    [
      'not pre-approved, no approval needed by tier',
      false,
      false,
      false,
      true,
      'pending_approval',
    ],
    [
      'not pre-approved, tier requires approval',
      false,
      false,
      true,
      false,
      'pending_approval',
    ],
  ])(
    '%s',
    (
      _name,
      preApproved,
      domainListed,
      requireApproval,
      seatAvailable,
      outcome,
    ) => {
      const decision = decideRequest(
        input({
          group: group({ preApproved }),
          preApprovedDomains: domainListed ? ['domain-alpha'] : [],
          tier: tier({ requireApproval }),
          seatAvailable,
        }),
      );
      expect(decision.outcome).toBe(outcome);
    },
  );

  it('routes approval to the default approvers and the group manager, without duplicates', () => {
    const decision = decideRequest(
      input({
        defaultApprovers: ['approver@example.com', 'manager-alpha@example.com'],
      }),
    );
    expect(decision).toEqual({
      outcome: 'pending_approval',
      approvers: ['approver@example.com', 'manager-alpha@example.com'],
    });
  });

  it.each([
    ['unknown group', { group: undefined }, 'UNKNOWN_GROUP'],
    ['inactive group', { group: group({ active: false }) }, 'GROUP_INACTIVE'],
    ['tier not configured', { tier: undefined }, 'UNKNOWN_TIER'],
    [
      'already a member (case-insensitive)',
      { groupMembers: ['User-001@Example.com'] },
      'ALREADY_MEMBER',
    ],
    [
      'duplicate open request',
      { openRequestTargets: ['user-001@example.com'] },
      'DUPLICATE_REQUEST',
    ],
    [
      'approval needed but nobody to approve',
      { defaultApprovers: [], group: group({ managerEmail: undefined }) },
      'NO_APPROVER',
    ],
  ])('refuses: %s', (_name, overrides, reason) => {
    expect(
      decideRequest(input(overrides as Partial<RequestDecisionInput>)),
    ).toEqual({
      outcome: 'refuse',
      reason,
    });
  });

  it('never auto-approves when the tier requires approval, even with no approver', () => {
    const decision = decideRequest(
      input({
        group: group({ preApproved: true, managerEmail: undefined }),
        tier: tier({ requireApproval: true }),
        defaultApprovers: [],
      }),
    );
    expect(decision).toEqual({ outcome: 'refuse', reason: 'NO_APPROVER' });
  });
});
