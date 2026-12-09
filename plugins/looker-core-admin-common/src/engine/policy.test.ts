import {
  decideRequest,
  isAllowedUserEmail,
  RequestDecisionInput,
} from './policy';
import { group, tier } from './testFixtures';

function input(
  overrides: Partial<RequestDecisionInput> = {},
): RequestDecisionInput {
  return {
    targetEmail: 'user-001@example.com',
    requesterEmail: 'user-001@example.com',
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

  it('routes approval to the default approvers and, when the tier allows it, the group manager, without duplicates', () => {
    expect(
      decideRequest(
        input({
          tier: tier({ managerCanApprove: true }),
          defaultApprovers: ['approver@example.com', 'Approver@Example.com'],
        }),
      ),
    ).toEqual({
      outcome: 'pending_approval',
      approvers: ['approver@example.com', 'manager-alpha@example.com'],
    });
  });

  it('leaves the group manager out when the tier does not allow manager approval', () => {
    expect(
      decideRequest(input({ tier: tier({ managerCanApprove: false }) })),
    ).toEqual({
      outcome: 'pending_approval',
      approvers: ['approver@example.com'],
    });
  });

  it('never lets the requester or the target approve the request', () => {
    expect(
      decideRequest(
        input({
          requesterEmail: 'Manager-Alpha@example.com',
          targetEmail: 'approver@example.com',
          tier: tier({ managerCanApprove: true }),
        }),
      ),
    ).toEqual({ outcome: 'refuse', reason: 'NO_APPROVER' });
    expect(
      decideRequest(
        input({
          requesterEmail: 'manager-alpha@example.com',
          targetEmail: 'manager-alpha@example.com',
          tier: tier({ managerCanApprove: true }),
          defaultApprovers: [
            'approver@example.com',
            'manager-alpha@example.com',
          ],
        }),
      ),
    ).toEqual({
      outcome: 'pending_approval',
      approvers: ['approver@example.com'],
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

describe('requests on behalf of someone else', () => {
  const preApproved = {
    group: group({ preApproved: true }),
    tier: tier({ requireApproval: false }),
  };

  it('sends a request for someone else to approval, even on a pre-approved group', () => {
    expect(
      decideRequest(
        input({ ...preApproved, requesterEmail: 'user-002@example.com' }),
      ).outcome,
    ).toBe('pending_approval');
  });

  it('lets the group manager or an admin act for a team member', () => {
    expect(
      decideRequest(
        input({
          ...preApproved,
          requesterEmail: 'user-002@example.com',
          requesterMayActForOthers: true,
        }),
      ).outcome,
    ).toBe('provision');
  });

  it('auto-approves a request for oneself on a pre-approved group', () => {
    expect(
      decideRequest(
        input({ ...preApproved, requesterEmail: 'User-001@Example.com' }),
      ).outcome,
    ).toBe('provision');
  });
});

describe('isAllowedUserEmail', () => {
  it.each([
    ['user-001@example.com', [], true],
    ['user-001@example.com', ['example.com'], true],
    ['User-001@EXAMPLE.com', ['example.com'], true],
    ['user-001@sub.example.com', ['example.com'], false],
    ['user-001@example.com.evil.test', ['example.com'], false],
    ['user-001@elsewhere.test', ['example.com', 'example.org'], false],
    ['not-an-email', ['example.com'], false],
  ] as const)('%s with %j -> %s', (email, domains, expected) => {
    expect(isAllowedUserEmail(email, domains)).toBe(expected);
  });
});
