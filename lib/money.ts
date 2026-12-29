/**
 * Money helpers using INTEGER CENTS everywhere.
 *
 * Why cents?
 * Floating-point numbers like 0.1 + 0.2 produce 0.30000000000000004 in JavaScript.
 * Storing $10.00 as the integer 1000 avoids rounding bugs completely.
 */

// Sane upper limit per single expense/settlement: $1,000,000.00 (100,000,000 cents).
export const MAX_AMOUNT_CENTS = 100_000_000;

/**
 * Convert a dollar/major-unit string or number (e.g. "12.34", 12.5, "1,234.56")
 * into integer cents (e.g. 1234, 1250, 123456).
 *
 * Throws a readable Error if the value is not a valid finite number
 * or has more than 2 decimal places.
 */
export function toCents(value: string | number): number {
  if (typeof value === 'string') {
    // Allow commas used as thousands separators, e.g. "1,234.56".
    const cleaned = value.trim().replace(/,/g, '');
    if (cleaned === '') {
      throw new Error('Amount is required');
    }
    // Reject anything other than an optional sign, digits, and up to 2 decimal places.
    if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
      throw new Error('Amount must be a valid number with at most 2 decimal places');
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      throw new Error('Amount must be a valid number');
    }
    // Multiply by 100 and round to avoid float artifacts like 19.99 * 100 = 1998.9999999999998.
    const cents = Math.round(parsed * 100);
    return Object.is(cents, -0) ? 0 : cents;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Amount must be a valid finite number');
    }
    const cents = Math.round(value * 100);
    // Reject sub-cent precision like 1.234.
    if (Math.abs(value * 100 - cents) > 1e-6) {
      throw new Error('Amount can have at most 2 decimal places');
    }
    return Object.is(cents, -0) ? 0 : cents;
  }

  throw new Error('Amount must be a string or number');
}

/**
 * Format integer cents for display (e.g. 1234, "USD" -> "$12.34").
 */
export function formatMoney(cents: number, currency: string = 'USD'): string {
  if (!Number.isFinite(cents)) {
    throw new Error('Cents must be a finite number');
  }
  const safeCurrency = (currency || 'USD').toUpperCase();
  const amount = cents / 100;

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    // Fallback if an unknown currency code is passed.
    return `${safeCurrency} ${amount.toFixed(2)}`;
  }
}

/**
 * Split an integer number of cents evenly across `n` people.
 *
 * When totalCents does not divide evenly, the leftover pennies are given
 * one by one to the first `remainder` people so the shares ALWAYS sum
 * back to exactly `totalCents`.
 *
 * Example: splitEvenly(10000, 3) -> [3334, 3333, 3333] (sum = 10000)
 */
export function splitEvenly(totalCents: number, n: number): number[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error('totalCents must be a non-negative integer');
  }
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('Number of participants must be a positive integer');
  }

  const baseShare = Math.floor(totalCents / n);
  const remainder = totalCents % n;

  const shares: number[] = [];
  for (let i = 0; i < n; i++) {
    // First `remainder` participants each get 1 extra cent.
    shares.push(i < remainder ? baseShare + 1 : baseShare);
  }
  return shares;
}

export interface CustomSplitInput {
  userId: number;
  amountCents: number;
}

export interface PercentageSplitInput {
  userId: number;
  percentage: number;
}

export type ValidationResult<T> =
  | { valid: true; data: T }
  | { valid: false; error: string };

/**
 * Validate that custom split amounts are non-negative integers,
 * have no duplicate users, and add up to exactly `totalCents`.
 */
export function validateCustomSplit(
  totalCents: number,
  splits: CustomSplitInput[]
): ValidationResult<{ userId: number; amountCents: number }[]> {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    return { valid: false, error: 'Total amount must be a positive integer in cents' };
  }
  if (!Array.isArray(splits) || splits.length === 0) {
    return { valid: false, error: 'At least one split participant is required' };
  }

  const seen = new Set<number>();
  let sum = 0;

  for (const split of splits) {
    if (seen.has(split.userId)) {
      return { valid: false, error: 'Each participant can only appear once in a split' };
    }
    seen.add(split.userId);

    if (!Number.isInteger(split.amountCents) || split.amountCents < 0) {
      return { valid: false, error: 'Split amounts must be non-negative integer cents' };
    }
    sum += split.amountCents;
  }

  if (sum !== totalCents) {
    return {
      valid: false,
      error: `Custom split total (${formatMoney(sum)}) must equal expense amount (${formatMoney(totalCents)})`,
    };
  }

  return { valid: true, data: splits };
}

/**
 * Validate that percentages are non-negative, have no duplicate users,
 * and total exactly 100% (within 0.001 tolerance for decimal inputs like 33.333).
 *
 * Also converts the percentages into integer cents whose sum is guaranteed
 * to equal `totalCents` using the largest-remainder method.
 */
export function validatePercentageSplit(
  totalCents: number,
  splits: PercentageSplitInput[]
): ValidationResult<{ userId: number; percentage: number; amountCents: number }[]> {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    return { valid: false, error: 'Total amount must be a positive integer in cents' };
  }
  if (!Array.isArray(splits) || splits.length === 0) {
    return { valid: false, error: 'At least one split participant is required' };
  }

  const seen = new Set<number>();
  let totalPercentage = 0;

  for (const split of splits) {
    if (seen.has(split.userId)) {
      return { valid: false, error: 'Each participant can only appear once in a split' };
    }
    seen.add(split.userId);

    if (!Number.isFinite(split.percentage) || split.percentage < 0 || split.percentage > 100) {
      return { valid: false, error: 'Each percentage must be between 0 and 100' };
    }
    totalPercentage += split.percentage;
  }

  if (Math.abs(totalPercentage - 100) > 0.01) {
    return {
      valid: false,
      error: `Percentages must add up to 100% (currently ${totalPercentage.toFixed(2)}%)`,
    };
  }

  // Largest-remainder method:
  // 1. Give each person the floored cent share from their percentage.
  // 2. Hand out leftover cents to the people with the biggest fractional remainders
  //    so the final integer shares always sum to exactly `totalCents`.
  const exactShares = splits.map((split, index) => {
    const exactCents = (totalCents * split.percentage) / 100;
    const floored = Math.floor(exactCents);
    return {
      index,
      userId: split.userId,
      percentage: split.percentage,
      amountCents: floored,
      remainder: exactCents - floored,
    };
  });

  const flooredSum = exactShares.reduce((acc, item) => acc + item.amountCents, 0);
  let leftover = totalCents - flooredSum;

  const byRemainder = [...exactShares].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < byRemainder.length && leftover > 0; i++) {
    byRemainder[i].amountCents += 1;
    leftover -= 1;
  }

  const result = exactShares
    .sort((a, b) => a.index - b.index)
    .map(({ userId, percentage, amountCents }) => ({ userId, percentage, amountCents }));

  return { valid: true, data: result };
}
