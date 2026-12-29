import { describe, it, expect } from 'vitest';
import {
  toCents,
  formatMoney,
  splitEvenly,
  validateCustomSplit,
  validatePercentageSplit,
} from './money';

describe('toCents', () => {
  it('converts common string and number values accurately', () => {
    expect(toCents('0')).toBe(0);
    expect(toCents(0)).toBe(0);
    expect(toCents('0.01')).toBe(1);
    expect(toCents(0.01)).toBe(1);
    expect(toCents('19.99')).toBe(1999);
    expect(toCents(19.99)).toBe(1999);
    expect(toCents('1,234.56')).toBe(123456);
    expect(toCents(' 42.5 ')).toBe(4250);
  });

  it('handles large amounts accurately', () => {
    expect(toCents('999999.99')).toBe(99_999_999);
    expect(toCents(1_000_000)).toBe(100_000_000);
  });

  it('rejects invalid inputs and more than 2 decimal places', () => {
    expect(() => toCents('')).toThrow();
    expect(() => toCents('abc')).toThrow();
    expect(() => toCents('12.345')).toThrow();
    expect(() => toCents(1.234)).toThrow();
    expect(() => toCents(NaN)).toThrow();
    expect(() => toCents(Infinity)).toThrow();
  });
});

describe('formatMoney', () => {
  it('formats integer cents into readable currency strings', () => {
    expect(formatMoney(0, 'USD')).toBe('$0.00');
    expect(formatMoney(1, 'USD')).toBe('$0.01');
    expect(formatMoney(123456, 'USD')).toBe('$1,234.56');
    expect(formatMoney(-500, 'USD')).toBe('-$5.00');
    expect(formatMoney(1000, 'EUR')).toBe('€10.00');
  });
});

describe('splitEvenly', () => {
  it('handles 0 cents', () => {
    expect(splitEvenly(0, 3)).toEqual([0, 0, 0]);
  });

  it('handles 1 cent split multiple ways', () => {
    expect(splitEvenly(1, 3)).toEqual([1, 0, 0]);
    expect(splitEvenly(1, 1)).toEqual([1]);
  });

  it('distributes leftover cents so 3-way, 7-way, and 11-way splits sum exactly', () => {
    const threeWay = splitEvenly(10000, 3);
    expect(threeWay).toEqual([3334, 3333, 3333]);
    expect(threeWay.reduce((a, b) => a + b, 0)).toBe(10000);

    const sevenWay = splitEvenly(10000, 7);
    expect(sevenWay).toHaveLength(7);
    expect(sevenWay.reduce((a, b) => a + b, 0)).toBe(10000);
    expect(Math.max(...sevenWay) - Math.min(...sevenWay)).toBeLessThanOrEqual(1);

    const elevenWay = splitEvenly(12345, 11);
    expect(elevenWay).toHaveLength(11);
    expect(elevenWay.reduce((a, b) => a + b, 0)).toBe(12345);
    expect(Math.max(...elevenWay) - Math.min(...elevenWay)).toBeLessThanOrEqual(1);
  });

  it('handles huge values accurately', () => {
    const huge = 99_999_999;
    const shares = splitEvenly(huge, 7);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(huge);
    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
  });

  it('throws on invalid inputs', () => {
    expect(() => splitEvenly(-1, 3)).toThrow();
    expect(() => splitEvenly(100, 0)).toThrow();
    expect(() => splitEvenly(100, -2)).toThrow();
    expect(() => splitEvenly(10.5, 2)).toThrow();
  });
});

describe('validateCustomSplit', () => {
  it('accepts splits that sum exactly to totalCents', () => {
    const res = validateCustomSplit(1000, [
      { userId: 1, amountCents: 600 },
      { userId: 2, amountCents: 400 },
    ]);
    expect(res.valid).toBe(true);
  });

  it('rejects mismatched totals, negatives, and duplicate users', () => {
    expect(
      validateCustomSplit(1000, [
        { userId: 1, amountCents: 600 },
        { userId: 2, amountCents: 399 },
      ]).valid
    ).toBe(false);

    expect(
      validateCustomSplit(1000, [
        { userId: 1, amountCents: 1100 },
        { userId: 2, amountCents: -100 },
      ]).valid
    ).toBe(false);

    expect(
      validateCustomSplit(1000, [
        { userId: 1, amountCents: 500 },
        { userId: 1, amountCents: 500 },
      ]).valid
    ).toBe(false);
  });
});

describe('validatePercentageSplit', () => {
  it('accepts percentages summing to 100 and produces exact integer cents', () => {
    const res = validatePercentageSplit(10000, [
      { userId: 1, percentage: 33.33 },
      { userId: 2, percentage: 33.33 },
      { userId: 3, percentage: 33.34 },
    ]);
    expect(res.valid).toBe(true);
    if (res.valid) {
      const sum = res.data.reduce((acc, s) => acc + s.amountCents, 0);
      expect(sum).toBe(10000);
    }
  });

  it('rejects percentages that do not sum to 100', () => {
    expect(
      validatePercentageSplit(10000, [
        { userId: 1, percentage: 50 },
        { userId: 2, percentage: 40 },
      ]).valid
    ).toBe(false);
  });

  it('rejects out-of-range percentages and duplicate users', () => {
    expect(
      validatePercentageSplit(10000, [
        { userId: 1, percentage: 120 },
        { userId: 2, percentage: -20 },
      ]).valid
    ).toBe(false);

    expect(
      validatePercentageSplit(10000, [
        { userId: 1, percentage: 50 },
        { userId: 1, percentage: 50 },
      ]).valid
    ).toBe(false);
  });
});
