import {
  computeQueuePositions,
  planPromotions,
  seatAvailability,
  SeatState,
} from './queue';

function state(overrides: Partial<SeatState> = {}): SeatState {
  return {
    groups: [
      { id: 'gA', tierId: 'viewer', seatCap: 2 },
      { id: 'gB', tierId: 'viewer', seatCap: 5 },
      { id: 'gC', tierId: 'developer' },
    ],
    tierCaps: {},
    activeSeats: [],
    queue: [],
    ...overrides,
  };
}

const seat = (groupId: string, n: number) =>
  Array.from({ length: n }, () => ({ groupId }));

describe('seatAvailability', () => {
  it('has no limit without a cap (absent or 0)', () => {
    expect(seatAvailability(state(), 'gC')).toEqual({
      available: true,
      groupFree: null,
      tierFree: null,
    });
    const s = state({
      groups: [{ id: 'gA', tierId: 'viewer', seatCap: 0 }],
      activeSeats: seat('gA', 9),
    });
    expect(seatAvailability(s, 'gA').available).toBe(true);
  });

  it('uses the tighter of the group cap and the tier global cap', () => {
    const s = state({
      tierCaps: { viewer: 3 },
      activeSeats: [...seat('gA', 1), ...seat('gB', 2)],
    });
    expect(seatAvailability(s, 'gB')).toEqual({
      available: false,
      groupFree: 3,
      tierFree: 0,
    });
    expect(
      seatAvailability(state({ activeSeats: seat('gA', 2) }), 'gA'),
    ).toEqual({
      available: false,
      groupFree: 0,
      tierFree: null,
    });
  });

  it('treats an unknown group as unavailable', () => {
    expect(seatAvailability(state(), 'missing').available).toBe(false);
  });
});

describe('computeQueuePositions', () => {
  it('numbers each group queue from 1 by creation time, then id', () => {
    const positions = computeQueuePositions([
      { requestId: 'r3', groupId: 'gA', createdAt: '2026-01-03T00:00:00Z' },
      { requestId: 'r2', groupId: 'gA', createdAt: '2026-01-01T00:00:00Z' },
      { requestId: 'r1', groupId: 'gA', createdAt: '2026-01-01T00:00:00Z' },
      { requestId: 'r9', groupId: 'gB', createdAt: '2026-01-02T00:00:00Z' },
    ]);
    expect(positions).toEqual({ r1: 1, r2: 2, r3: 3, r9: 1 });
  });

  it('leaves no gap when a request leaves the queue', () => {
    const positions = computeQueuePositions([
      { requestId: 'r1', groupId: 'gA', createdAt: '2026-01-01T00:00:00Z' },
      { requestId: 'r3', groupId: 'gA', createdAt: '2026-01-03T00:00:00Z' },
    ]);
    expect(positions).toEqual({ r1: 1, r3: 2 });
  });
});

describe('planPromotions', () => {
  const q = (requestId: string, groupId: string, day: number) => ({
    requestId,
    groupId,
    createdAt: `2026-01-0${day}T00:00:00Z`,
  });

  it('promotes the oldest request of the group when one seat frees', () => {
    const s = state({
      activeSeats: seat('gA', 1),
      queue: [q('t3', 'gA', 3), q('t1', 'gA', 1), q('t2', 'gA', 2)],
    });
    expect(planPromotions(s)).toEqual(['t1']);
  });

  it('never lets a request with an unreadable creation time jump ahead of a dated one', () => {
    const s = state({
      activeSeats: seat('gA', 1),
      queue: [
        { requestId: 'a0', groupId: 'gA', createdAt: 'not-a-date' },
        q('t2', 'gA', 2),
      ],
    });
    expect(planPromotions(s)).toEqual(['t2']);
    expect(computeQueuePositions(s.queue)).toEqual({ t2: 1, a0: 2 });
  });

  it('orders by queue entry time, not creation time: an old request queued late waits behind (#38)', () => {
    const s = state({
      activeSeats: seat('gA', 1),
      queue: [
        {
          requestId: 'old',
          groupId: 'gA',
          createdAt: '2026-01-01T00:00:00Z',
          queuedAt: '2026-01-05T00:00:00Z',
        },
        {
          requestId: 'early',
          groupId: 'gA',
          createdAt: '2026-01-03T00:00:00Z',
          queuedAt: '2026-01-03T00:00:00Z',
        },
      ],
    });
    expect(planPromotions(s)).toEqual(['early']);
    expect(computeQueuePositions(s.queue)).toEqual({ early: 1, old: 2 });
  });

  it('falls back to the creation time when the queue entry time is absent or unreadable (#38)', () => {
    const s = state({
      activeSeats: seat('gA', 1),
      queue: [
        {
          requestId: 'b',
          groupId: 'gA',
          createdAt: '2026-01-04T00:00:00Z',
          queuedAt: 'not-a-date',
        },
        q('a', 'gA', 2),
      ],
    });
    expect(computeQueuePositions(s.queue)).toEqual({ a: 1, b: 2 });
  });

  it('does not promote across groups', () => {
    const s = state({ activeSeats: seat('gA', 1), queue: [q('b1', 'gB', 1)] });
    expect(
      planPromotions(
        state({ activeSeats: seat('gA', 2), queue: [q('a1', 'gA', 1)] }),
      ),
    ).toEqual([]);
    expect(planPromotions(s)).toEqual(['b1']);
  });

  it('promotes everybody when there are more free seats than queued requests', () => {
    const s = state({ queue: [q('b1', 'gB', 1), q('b2', 'gB', 2)] });
    expect(planPromotions(s)).toEqual(['b1', 'b2']);
  });

  it('shares a tier global cap across groups in global FIFO order', () => {
    const s = state({
      tierCaps: { viewer: 2 },
      activeSeats: seat('gA', 1),
      queue: [q('b1', 'gB', 2), q('a1', 'gA', 1), q('b2', 'gB', 3)],
    });
    expect(planPromotions(s)).toEqual(['a1']);
  });

  it('never exceeds min(free seats, queue length) and keeps order stable (property)', () => {
    for (let cap = 0; cap <= 4; cap++) {
      for (let active = 0; active <= 4; active++) {
        for (let queued = 0; queued <= 4; queued++) {
          const s = state({
            groups: [{ id: 'gA', tierId: 'viewer', seatCap: cap }],
            activeSeats: seat('gA', active),
            queue: Array.from({ length: queued }, (_, i) =>
              q(`r${i}`, 'gA', i + 1),
            ),
          });
          const promoted = planPromotions(s);
          const free = cap === 0 ? Infinity : Math.max(0, cap - active);
          expect(promoted.length).toBe(Math.min(free, queued));
          expect(promoted).toEqual(
            Array.from({ length: promoted.length }, (_, i) => `r${i}`),
          );
        }
      }
    }
  });
});
