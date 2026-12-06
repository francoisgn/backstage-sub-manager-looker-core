import type {
  LicenceTier,
  ManagedGroup,
  MembershipStatus,
  TierPolicy,
} from '../model/types';

/** Statuses that hold a paid seat. */
const SEAT_STATUSES: ReadonlySet<MembershipStatus> = new Set([
  'active',
  'idle_warned',
]);

/** @public */
export interface SeatRow {
  key: string;
  seats: number;
  idleOver30: number;
  idleOver60: number;
  /** Sum of the known monthly costs; `null` when no seat of the row has a known cost. */
  monthlyCost: number | null;
  annualCost: number | null;
  /** Seats whose tier has no unit cost. */
  unpricedSeats: number;
}

/** @public */
export interface TierRow extends SeatRow {
  licenceTier: LicenceTier;
  cap: number | null;
  /** seats / cap, `null` without a cap. */
  utilisation: number | null;
}

/** @public */
export interface SeatSummary {
  byTier: TierRow[];
  byDomain: SeatRow[];
  byCostCenter: SeatRow[];
  totals: SeatRow;
}

/** Key of the cost-centre row of groups without a cost centre. @public */
export const NO_COST_CENTER = '(none)';

/**
 * Unit cost of a tier: its own, else the cost of the tier named by its licence tier (an adopter tier such as
 * `conversational_analytics` mapped to `viewer`), else unknown (never 0).
 *
 * @public
 */
export function unitCostOf(
  tierId: string,
  tiers: Readonly<Record<string, TierPolicy>>,
): number | null {
  const own = Object.prototype.hasOwnProperty.call(tiers, tierId)
    ? tiers[tierId]
    : undefined;
  if (!own) return null;
  if (own.monthlyUnitCost !== undefined) return own.monthlyUnitCost;
  const licence =
    own.licenceTier !== tierId &&
    Object.prototype.hasOwnProperty.call(tiers, own.licenceTier)
      ? tiers[own.licenceTier]
      : undefined;
  return licence?.monthlyUnitCost ?? null;
}

function emptyRow(key: string): SeatRow {
  return {
    key,
    seats: 0,
    idleOver30: 0,
    idleOver60: 0,
    monthlyCost: null,
    annualCost: null,
    unpricedSeats: 0,
  };
}

function addSeat(row: SeatRow, idleDays: number | null, cost: number | null) {
  row.seats += 1;
  if (idleDays !== null && idleDays > 30) row.idleOver30 += 1;
  if (idleDays !== null && idleDays > 60) row.idleOver60 += 1;
  if (cost === null) {
    row.unpricedSeats += 1;
  } else {
    row.monthlyCost = (row.monthlyCost ?? 0) + cost;
    row.annualCost = row.monthlyCost * 12;
  }
}

const sortRows = <T extends SeatRow>(rows: Iterable<T>) =>
  [...rows].sort((a, b) => (a.key < b.key ? -1 : 1));

/**
 * Seats, idle seats and estimated cost per tier, domain and cost centre (spec §4.4 KPIs and breakdown). Only seats
 * in an active status of a known group count. Costs are estimates from configured unit costs, no currency conversion.
 *
 * @public
 */
export function summariseSeats(
  memberships: ReadonlyArray<{
    groupId: string;
    idleDays: number | null;
    status: MembershipStatus;
  }>,
  groups: readonly ManagedGroup[],
  tiers: Readonly<Record<string, TierPolicy>>,
): SeatSummary {
  const groupById = new Map(groups.map(g => [g.id, g]));
  const byTier = new Map<string, TierRow>();
  const byDomain = new Map<string, SeatRow>();
  const byCostCenter = new Map<string, SeatRow>();
  const totals = emptyRow('total');
  const row = <T extends SeatRow>(
    map: Map<string, T>,
    key: string,
    make: () => T,
  ) => {
    let r = map.get(key);
    if (!r) {
      r = make();
      map.set(key, r);
    }
    return r;
  };
  for (const m of memberships) {
    const group = groupById.get(m.groupId);
    if (!group || !SEAT_STATUSES.has(m.status)) continue;
    const tierPolicy = Object.prototype.hasOwnProperty.call(
      tiers,
      group.roleTier,
    )
      ? tiers[group.roleTier]
      : undefined;
    const cost = unitCostOf(group.roleTier, tiers);
    const tierRow = row(byTier, group.roleTier, () => {
      const cap =
        tierPolicy?.globalSeatCap && tierPolicy.globalSeatCap > 0
          ? tierPolicy.globalSeatCap
          : null;
      return {
        ...emptyRow(group.roleTier),
        licenceTier: tierPolicy?.licenceTier ?? 'viewer',
        cap,
        utilisation: null,
      };
    });
    addSeat(tierRow, m.idleDays, cost);
    addSeat(
      row(byDomain, group.domain, () => emptyRow(group.domain)),
      m.idleDays,
      cost,
    );
    const cc = group.costCenter ?? NO_COST_CENTER;
    addSeat(
      row(byCostCenter, cc, () => emptyRow(cc)),
      m.idleDays,
      cost,
    );
    addSeat(totals, m.idleDays, cost);
  }
  for (const r of byTier.values()) {
    r.utilisation = r.cap === null ? null : r.seats / r.cap;
  }
  return {
    byTier: sortRows(byTier.values()).map(
      ({
        key,
        licenceTier,
        seats,
        cap,
        utilisation,
        idleOver30,
        idleOver60,
        monthlyCost,
        annualCost,
        unpricedSeats,
      }) => ({
        key,
        licenceTier,
        seats,
        cap,
        utilisation,
        idleOver30,
        idleOver60,
        monthlyCost,
        annualCost,
        unpricedSeats,
      }),
    ),
    byDomain: sortRows(byDomain.values()),
    byCostCenter: sortRows(byCostCenter.values()),
    totals,
  };
}
