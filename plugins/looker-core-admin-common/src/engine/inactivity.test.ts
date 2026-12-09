import { evaluateInactivity, SeatActivity } from './inactivity';
import type { InactivityPolicy } from '../model/types';

const DAY = 86_400_000;
const NOW = Date.parse('2026-06-30T06:00:00Z');
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString();
const POLICY: InactivityPolicy = {
  graceDays: 14,
  warn1Days: 30,
  warn2Days: 45,
  reclaimDays: 60,
};

function seat(overrides: Partial<SeatActivity> = {}): SeatActivity {
  return { provisionedAt: daysAgo(200), departed: false, ...overrides };
}

describe('evaluateInactivity', () => {
  it.each([
    ['active yesterday', { lastLoginAt: daysAgo(1) }, 'none', 1],
    ['idle 29 days', { lastLoginAt: daysAgo(29) }, 'none', 29],
    ['idle 30 days: first reminder', { lastLoginAt: daysAgo(30) }, 'warn1', 30],
    [
      'idle 31 days, first reminder sent',
      { lastLoginAt: daysAgo(31), warn1SentAt: daysAgo(1) },
      'none',
      31,
    ],
    [
      'idle 46 days, first reminder sent: final warning',
      { lastLoginAt: daysAgo(46), warn1SentAt: daysAgo(16) },
      'warn2',
      46,
    ],
    [
      'idle 50 days, nothing sent yet: final warning, not the first',
      { lastLoginAt: daysAgo(50) },
      'warn2',
      50,
    ],
    [
      'idle 61 days, final warning sent 15 days ago: reclaim',
      {
        lastLoginAt: daysAgo(61),
        warn1SentAt: daysAgo(31),
        warn2SentAt: daysAgo(15),
      },
      'reclaim',
      61,
    ],
    [
      'idle 61 days, final warning never sent: warn first',
      { lastLoginAt: daysAgo(61), warn1SentAt: daysAgo(31) },
      'warn2',
      61,
    ],
    [
      'idle 80 days, final warning sent yesterday: wait for the full notice period',
      {
        lastLoginAt: daysAgo(80),
        warn1SentAt: daysAgo(1),
        warn2SentAt: daysAgo(1),
      },
      'none',
      80,
    ],
    [
      'the latest of login and query counts',
      { lastLoginAt: daysAgo(90), lastQueryAt: daysAgo(3) },
      'none',
      3,
    ],
    [
      'never logged in: idle since provisioning',
      { provisionedAt: daysAgo(31) },
      'warn1',
      31,
    ],
    [
      'inside the grace period, whatever the activity',
      { provisionedAt: daysAgo(10) },
      'none',
      10,
    ],
  ])('%s', (_name, overrides, action, idleDays) => {
    expect(evaluateInactivity(seat(overrides), POLICY, NOW)).toEqual({
      action,
      idleDays,
    });
  });

  it('reclaims a departed user at once, without warning and even in the grace period', () => {
    expect(
      evaluateInactivity(
        seat({
          departed: true,
          provisionedAt: daysAgo(2),
          lastLoginAt: daysAgo(1),
        }),
        POLICY,
        NOW,
      ),
    ).toEqual({
      action: 'reclaim',
      idleDays: 1,
    });
  });

  it('resets the warnings when the user became active after a warning', () => {
    expect(
      evaluateInactivity(
        seat({ lastLoginAt: daysAgo(2), warn1SentAt: daysAgo(5) }),
        POLICY,
        NOW,
      ),
    ).toEqual({ action: 'reset_warnings', idleDays: 2 });
  });

  it('counts idle days from the provisioning of this seat when the last activity is older (re-granted seat)', () => {
    // Promoted from the waitlist 15 days ago; Looker still remembers a sign-in from 100 days ago.
    const regranted = seat({
      provisionedAt: daysAgo(15),
      lastLoginAt: daysAgo(100),
    });
    expect(evaluateInactivity(regranted, POLICY, NOW)).toEqual({
      action: 'none',
      idleDays: 15,
    });
    expect(evaluateInactivity(regranted, POLICY, NOW + 15 * DAY)).toEqual({
      action: 'warn1',
      idleDays: 30,
    });
  });

  it('reclaims a departed user even in a tier without policy', () => {
    expect(
      evaluateInactivity(seat({ departed: true }), undefined, NOW),
    ).toEqual({
      action: 'reclaim',
      idleDays: 200,
    });
  });

  it('does not reset warnings without any activity, nor for activity older than the warning', () => {
    expect(
      evaluateInactivity(
        seat({ provisionedAt: daysAgo(200), warn1SentAt: daysAgo(20) }),
        POLICY,
        NOW,
      ),
    ).toEqual({ action: 'warn2', idleDays: 200 });
    expect(
      evaluateInactivity(
        seat({ lastLoginAt: daysAgo(40), warn1SentAt: daysAgo(10) }),
        POLICY,
        NOW,
      ),
    ).toEqual({ action: 'none', idleDays: 40 });
  });

  it('does nothing for a tier without policy', () => {
    expect(
      evaluateInactivity(
        seat({ provisionedAt: daysAgo(500), lastLoginAt: daysAgo(400) }),
        undefined,
        NOW,
      ),
    ).toEqual({ action: 'none', idleDays: 400 });
  });

  it('is idempotent: once the action is recorded, a retry at the same time does nothing (property)', () => {
    for (let idle = 0; idle <= 120; idle++) {
      let s = seat({ lastLoginAt: daysAgo(idle) });
      for (let step = 0; step < 4; step++) {
        const { action } = evaluateInactivity(s, POLICY, NOW);
        if (action === 'warn1')
          s = { ...s, warn1SentAt: new Date(NOW).toISOString() };
        else if (action === 'warn2')
          s = { ...s, warn2SentAt: new Date(NOW).toISOString() };
        else break;
      }
      const again = evaluateInactivity(s, POLICY, NOW).action;
      expect(['none', 'reclaim']).toContain(again);
      expect(again === 'reclaim' && !s.warn2SentAt).toBe(false);
    }
  });
});
