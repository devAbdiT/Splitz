import { describe, it, expect } from 'vitest';
import { computeTripInsights } from './insights';

describe('computeTripInsights', () => {
  it('computes category, member, and daily totals accurately in integer cents', () => {
    const members = [
      { id: 1, name: 'Alex', email: 'alex@example.com' },
      { id: 2, name: 'Sam', email: 'sam@example.com' },
    ];
    const expenses = [
      { id: 1, date: '2026-05-02', category: 'Food', paidById: 1, baseAmountCents: 6000 },
      { id: 2, date: '2026-05-01', category: 'Lodging', paidById: 2, baseAmountCents: 4000 },
    ];
    const splits = [
      { userId: 1, baseAmountCents: 3000 },
      { userId: 2, baseAmountCents: 3000 },
      { userId: 1, baseAmountCents: 2000 },
      { userId: 2, baseAmountCents: 2000 },
    ];

    const res = computeTripInsights(members, expenses, splits);

    expect(res.totalSpentCents).toBe(10000);
    expect(res.expenseCount).toBe(2);
    expect(res.categoryTotals).toEqual([
      { category: 'Food', amountCents: 6000, percentage: 60 },
      { category: 'Lodging', amountCents: 4000, percentage: 40 },
    ]);
    expect(res.memberTotals).toEqual([
      { userId: 1, name: 'Alex', paidCents: 6000, owedCents: 5000, netCents: 1000 },
      { userId: 2, name: 'Sam', paidCents: 4000, owedCents: 5000, netCents: -1000 },
    ]);
    expect(res.dailyTotals).toEqual([
      { date: '2026-05-01', amountCents: 4000 },
      { date: '2026-05-02', amountCents: 6000 },
    ]);
  });

  it('handles empty trip cleanly', () => {
    const res = computeTripInsights([], [], []);
    expect(res.totalSpentCents).toBe(0);
    expect(res.expenseCount).toBe(0);
    expect(res.categoryTotals).toEqual([]);
    expect(res.memberTotals).toEqual([]);
    expect(res.dailyTotals).toEqual([]);
  });
});
