import { planReplacement, ReplacementInput } from './replacement';
import { group } from './testFixtures';

function input(overrides: Partial<ReplacementInput> = {}): ReplacementInput {
  return {
    requesterEmail: 'manager-alpha@example.com',
    requesterIsAdmin: false,
    group: group(),
    groupMembers: ['user-001@example.com', 'user-002@example.com'],
    outgoingEmail: 'user-001@example.com',
    incomingEmail: 'user-003@example.com',
    incomingActive: true,
    ...overrides,
  };
}

describe('planReplacement', () => {
  it('adds the incoming user before removing the outgoing one', () => {
    expect(planReplacement(input())).toEqual({
      ok: true,
      operations: [
        {
          op: 'add',
          groupId: 'env-a:looker-alpha-viewers@example.com',
          email: 'user-003@example.com',
        },
        {
          op: 'remove',
          groupId: 'env-a:looker-alpha-viewers@example.com',
          email: 'user-001@example.com',
        },
      ],
    });
  });

  it('lets an admin replace in any group, and normalises e-mails', () => {
    const plan = planReplacement(
      input({
        requesterEmail: 'admin@example.com',
        requesterIsAdmin: true,
        outgoingEmail: ' User-001@Example.com ',
      }),
    );
    expect(plan.ok).toBe(true);
  });

  it.each([
    [
      'outgoing not a member',
      { outgoingEmail: 'user-009@example.com' },
      'NOT_A_MEMBER',
    ],
    [
      'incoming already a member',
      { incomingEmail: 'user-002@example.com' },
      'ALREADY_MEMBER',
    ],
    ['incoming departed', { incomingActive: false }, 'INCOMING_INACTIVE'],
    [
      'requester neither manager nor admin',
      { requesterEmail: 'user-002@example.com' },
      'NOT_ALLOWED',
    ],
    ['same person', { incomingEmail: 'USER-001@example.com' }, 'SAME_USER'],
    ['inactive group', { group: group({ active: false }) }, 'GROUP_INACTIVE'],
  ])('refuses: %s', (_name, overrides, reason) => {
    expect(planReplacement(input(overrides))).toEqual({ ok: false, reason });
  });
});
