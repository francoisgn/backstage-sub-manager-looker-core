import type { InactivityPolicy } from '../model/types';

const DAY_MS = 86_400_000;

/**
 * What the activity job knows about one seat (spec §4.3, `memberships`). Times are ISO 8601.
 *
 * @public
 */
export interface SeatActivity {
  provisionedAt: string;
  lastLoginAt?: string;
  lastQueryAt?: string;
  warn1SentAt?: string;
  warn2SentAt?: string;
  /** The directory reports the user as departed. */
  departed: boolean;
}

/** @public */
export type InactivityAction =
  | 'none'
  | 'warn1'
  | 'warn2'
  | 'reclaim'
  | 'reset_warnings';

/** @public */
export interface InactivityDecision {
  action: InactivityAction;
  /** Whole days since the last activity (or since provisioning when the user never signed in). */
  idleDays: number;
}

const ms = (iso: string | undefined) => (iso ? Date.parse(iso) : Number.NaN);

/**
 * Notice-before-reclaim decision for one seat (pure, `now` in milliseconds). Rules:
 * - idle days run from the latest of sign-in, query and this seat's provisioning;
 * - a departed user is reclaimed at once (spec: "0 days on employee departure");
 * - no policy for the tier: nothing; inside the grace period after provisioning: nothing;
 * - activity after a warning resets the warnings;
 * - idle >= warn1 with no warning yet: first reminder; idle >= warn2 without a final warning: final warning (even if
 *   the first was never sent, after an outage);
 * - reclaim only when idle >= reclaimDays AND the final warning was sent at least (reclaimDays - warn2Days) days ago,
 *   so the documented notice period is always given;
 * - once a warning is recorded, evaluating again at the same time returns `none` (idempotent across retries).
 *
 * @public
 */
export function evaluateInactivity(
  seat: SeatActivity,
  policy: InactivityPolicy | undefined,
  now: number,
): InactivityDecision {
  const activity = [ms(seat.lastLoginAt), ms(seat.lastQueryAt)].filter(
    t => !Number.isNaN(t),
  );
  // Activity before this seat was provisioned (an earlier seat, re-granted later) never shortens the notice.
  const lastActivity = Math.max(ms(seat.provisionedAt), ...activity);
  const lastRealActivity = activity.length > 0 ? Math.max(...activity) : Number.NaN;
  const idleDays = Math.max(0, Math.floor((now - lastActivity) / DAY_MS));
  const decide = (action: InactivityAction) => ({ action, idleDays });

  if (seat.departed) return decide('reclaim');
  if (!policy) return decide('none');
  if (now - ms(seat.provisionedAt) < policy.graceDays * DAY_MS)
    return decide('none');

  const warnings = [ms(seat.warn1SentAt), ms(seat.warn2SentAt)].filter(
    t => !Number.isNaN(t),
  );
  if (
    warnings.length > 0 &&
    lastRealActivity > Math.min(...warnings)
  ) {
    return decide('reset_warnings');
  }
  if (seat.warn2SentAt) {
    const noticeGiven =
      now - ms(seat.warn2SentAt) >=
      (policy.reclaimDays - policy.warn2Days) * DAY_MS;
    return decide(
      idleDays >= policy.reclaimDays && noticeGiven ? 'reclaim' : 'none',
    );
  }
  if (idleDays >= policy.warn2Days) return decide('warn2');
  if (idleDays >= policy.warn1Days && !seat.warn1SentAt) return decide('warn1');
  return decide('none');
}
