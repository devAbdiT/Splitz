import { describe, it, expect, beforeEach } from 'vitest';
import { computeExpenseSplits } from './expense-service';
import { convertToBaseCents, clearExchangeRateCache, getExchangeRate } from './exchange-rates';
import { formatAuditSummary } from './audit-format';

describe('computeExpenseSplits', () => {
  it('computes equal splits and guarantees exact sums in both currencies', () => {
    const res = computeExpenseSplits({
      amountCents: 10000,
      baseAmountCents: 10850,
      splitType: 'equal',
      allMemberIds: [1, 2, 3],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows.map((r) => r.amountCents)).toEqual([3334, 3333, 3333]);
      expect(res.rows.reduce((s, r) => s + r.amountCents, 0)).toBe(10000);
      expect(res.rows.reduce((s, r) => s + r.baseAmountCents, 0)).toBe(10850);
    }
  });

  it('computes equal splits for a chosen subset of participants', () => {
    const res = computeExpenseSplits({
      amountCents: 5000,
      baseAmountCents: 5000,
      splitType: 'equal',
      participantIds: [2, 3],
      allMemberIds: [1, 2, 3],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows).toHaveLength(2);
      expect(res.rows.map((r) => r.userId)).toEqual([2, 3]);
      expect(res.rows.map((r) => r.amountCents)).toEqual([2500, 2500]);
    }
  });

  it('computes custom splits and scales baseAmountCents accurately', () => {
    const res = computeExpenseSplits({
      amountCents: 1000,
      baseAmountCents: 1233,
      splitType: 'custom',
      allMemberIds: [1, 2, 3],
      splits: [
        { userId: 1, amountCents: 500 },
        { userId: 2, amountCents: 300 },
        { userId: 3, amountCents: 200 },
      ],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows.reduce((s, r) => s + r.amountCents, 0)).toBe(1000);
      expect(res.rows.reduce((s, r) => s + r.baseAmountCents, 0)).toBe(1233);
    }
  });

  it('computes percentage splits and preserves exact sums', () => {
    const res = computeExpenseSplits({
      amountCents: 10000,
      baseAmountCents: 10000,
      splitType: 'percentage',
      allMemberIds: [1, 2, 3],
      splits: [
        { userId: 1, percentage: 50 },
        { userId: 2, percentage: 25 },
        { userId: 3, percentage: 25 },
      ],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rows.map((r) => r.amountCents)).toEqual([5000, 2500, 2500]);
      expect(res.rows.every((r) => r.percentage !== null)).toBe(true);
    }
  });

  it('rejects mismatched custom or percentage splits', () => {
    expect(
      computeExpenseSplits({
        amountCents: 1000,
        baseAmountCents: 1000,
        splitType: 'custom',
        allMemberIds: [1, 2],
        splits: [
          { userId: 1, amountCents: 400 },
          { userId: 2, amountCents: 500 },
        ],
      }).ok
    ).toBe(false);

    expect(
      computeExpenseSplits({
        amountCents: 1000,
        baseAmountCents: 1000,
        splitType: 'percentage',
        allMemberIds: [1, 2],
        splits: [
          { userId: 1, percentage: 60 },
          { userId: 2, percentage: 30 },
        ],
      }).ok
    ).toBe(false);
  });
});

describe('exchange rates', () => {
  beforeEach(() => clearExchangeRateCache());

  it('returns identity rate 1 for same currency', async () => {
    const res = await getExchangeRate('USD', 'usd');
    expect(res).toEqual({ rate: 1, source: 'identity' });
  });

  it('converts integer cents to base currency accurately', () => {
    expect(convertToBaseCents(1000, 1.085)).toBe(1085);
    expect(convertToBaseCents(333, 1.5)).toBe(500);
  });
});

describe('formatAuditSummary', () => {
  it('formats create, update amount, and delete messages clearly', () => {
    const created = formatAuditSummary({
      id: 1,
      changeType: 'create',
      at: new Date().toISOString(),
      changedByName: 'Sam',
      changedByEmail: 'sam@example.com',
      beforeData: null,
      afterData: { amountCents: 4000, currency: 'USD' },
    });
    expect(created.message).toContain('Sam added this expense ($40.00)');

    const updated = formatAuditSummary({
      id: 2,
      changeType: 'update',
      at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      changedByName: 'Sam',
      changedByEmail: 'sam@example.com',
      beforeData: { amountCents: 4000, currency: 'USD' },
      afterData: { amountCents: 4500, currency: 'USD' },
    });
    expect(updated.message).toContain('Sam changed the amount from $40.00 to $45.00');
    expect(updated.relativeTime).toBe('2h ago');

    const deleted = formatAuditSummary({
      id: 3,
      changeType: 'delete',
      at: new Date().toISOString(),
      changedByName: 'Sam',
      changedByEmail: 'sam@example.com',
      beforeData: { amountCents: 4500, currency: 'USD' },
      afterData: { deletedAt: new Date().toISOString() },
    });
    expect(deleted.message).toBe('Sam deleted this expense');
  });
});
