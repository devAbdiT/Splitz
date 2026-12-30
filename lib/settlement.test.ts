import { describe, it, expect } from 'vitest';
import {
  computeBalances,
  computeGreedyTransfers,
  computeSettlementPlan,
  type Transfer,
} from './settlement';

function applyTransfers(balances: Map<number, number>, transfers: Transfer[]) {
  const result = new Map(balances);
  for (const t of transfers) {
    expect(t.amountCents).toBeGreaterThan(0);
    expect(Number.isInteger(t.amountCents)).toBe(true);
    expect(t.fromUserId).not.toBe(t.toUserId);
    // Payer's net increases toward 0; receiver's net decreases toward 0.
    result.set(t.fromUserId, (result.get(t.fromUserId) ?? 0) + t.amountCents);
    result.set(t.toUserId, (result.get(t.toUserId) ?? 0) - t.amountCents);
  }
  return result;
}

describe('computeBalances', () => {
  it('computes net balances in integer cents and ignores pending settlements', () => {
    const balances = computeBalances(
      [1, 2, 3],
      [{ paidById: 1, amountCents: 9000 }],
      [
        { userId: 1, amountCents: 3000 },
        { userId: 2, amountCents: 3000 },
        { userId: 3, amountCents: 3000 },
      ],
      [
        { fromUserId: 2, toUserId: 1, amountCents: 3000, status: 'pending' },
        { fromUserId: 3, toUserId: 1, amountCents: 1000, status: 'settled' },
      ]
    );

    expect(balances.get(1)).toBe(5000);
    expect(balances.get(2)).toBe(-3000); // pending ignored
    expect(balances.get(3)).toBe(-2000); // settled counted
  });
});

describe('computeSettlementPlan', () => {
  it('returns 0 transfers when already balanced', () => {
    const plan = computeSettlementPlan(
      new Map([
        [1, 0],
        [2, 0],
        [3, 0],
      ])
    );
    expect(plan.transfers).toEqual([]);
    expect(plan.transferCount).toBe(0);
    expect(plan.strategy).toBe('optimal');
  });

  it('handles 2 people', () => {
    const plan = computeSettlementPlan(
      new Map([
        [1, 2500],
        [2, -2500],
      ])
    );
    expect(plan.transfers).toEqual([{ fromUserId: 2, toUserId: 1, amountCents: 2500 }]);
    expect(plan.strategy).toBe('optimal');
  });

  it('simplifies a 3-person chain (A owes B owes C -> A pays C)', () => {
    // A (-1000) owes B (+1000 - 1000 = 0), who owes C (+1000).
    const plan = computeSettlementPlan(
      new Map([
        [1, -1000],
        [2, 0],
        [3, 1000],
      ])
    );
    expect(plan.transfers).toEqual([{ fromUserId: 1, toUserId: 3, amountCents: 1000 }]);
    expect(plan.transferCount).toBe(1);
  });

  it('handles one creditor and many debtors', () => {
    const balances = new Map([
      [1, 9000],
      [2, -3000],
      [3, -3000],
      [4, -3000],
    ]);
    const plan = computeSettlementPlan(balances);
    expect(plan.transferCount).toBe(3);
    const settled = applyTransfers(balances, plan.transfers);
    for (const v of settled.values()) expect(v).toBe(0);
  });

  it('handles many creditors and one debtor', () => {
    const balances = new Map([
      [1, -9000],
      [2, 3000],
      [3, 3000],
      [4, 3000],
    ]);
    const plan = computeSettlementPlan(balances);
    expect(plan.transferCount).toBe(3);
    const settled = applyTransfers(balances, plan.transfers);
    for (const v of settled.values()) expect(v).toBe(0);
  });

  it('handles uneven cents cleanly', () => {
    const balances = new Map([
      [1, 10000 - 3334],
      [2, -3333],
      [3, -3333],
    ]);
    const plan = computeSettlementPlan(balances);
    expect(plan.transferCount).toBe(2);
    const settled = applyTransfers(balances, plan.transfers);
    for (const v of settled.values()) expect(v).toBe(0);
  });

  it('optimal finds strictly fewer transfers than greedy on an 8-person tricky case', () => {
    // Classic subset-sum case where greedy splits the largest creditor poorly,
    // while optimal cancels disjoint zero-sum subsets in fewer transfers.
    const balances = new Map([
      [1, -100],
      [2, -90],
      [3, -60],
      [4, -50],
      [5, 110],
      [6, 95],
      [7, 65],
      [8, 30],
    ]);
    const greedy = computeGreedyTransfers(balances);
    const optimal = computeSettlementPlan(balances);

    expect(optimal.strategy).toBe('optimal');
    expect(optimal.transferCount).toBeLessThan(greedy.length);

    const settled = applyTransfers(balances, optimal.transfers);
    for (const v of settled.values()) expect(v).toBe(0);
  });

  it('falls back to greedy when group exceeds maxOptimalParticipants', () => {
    const balances = new Map<number, number>();
    for (let i = 1; i <= 7; i++) {
      balances.set(i, -100 * i);
      balances.set(i + 7, 100 * i);
    }
    const plan = computeSettlementPlan(balances);
    expect(plan.strategy).toBe('greedy');
    expect(plan.fallbackReason).toBe('group_too_large');
    const settled = applyTransfers(balances, plan.transfers);
    for (const v of settled.values()) expect(v).toBe(0);
  });

  it('randomized property test: transfers always conserve money and zero out all balances', () => {
    // Simple deterministic LCG PRNG so tests are 100% reproducible.
    let seed = 42;
    const randInt = (max: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % max;
    };

    for (let trial = 0; trial < 50; trial++) {
      const n = 2 + randInt(8); // 2 to 9 people
      const balances = new Map<number, number>();
      let sum = 0;

      for (let i = 1; i < n; i++) {
        const val = randInt(20001) - 10000;
        balances.set(i, val);
        sum += val;
      }
      balances.set(n, -sum);

      const plan = computeSettlementPlan(balances);
      const settled = applyTransfers(balances, plan.transfers);

      // Every single person must end up at exactly 0 cents.
      for (const v of settled.values()) {
        expect(v).toBe(0);
      }

      // Total paid out must equal total received.
      const totalPaid = plan.transfers.reduce((acc, t) => acc + t.amountCents, 0);
      const totalPositive = Array.from(balances.values())
        .filter((v) => v > 0)
        .reduce((acc, v) => acc + v, 0);
      expect(totalPaid).toBeLessThanOrEqual(totalPositive);
    }
  });
});
