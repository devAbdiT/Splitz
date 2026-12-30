import { splitEvenly, validateCustomSplit, validatePercentageSplit } from './money';

export interface ComputedSplitRow {
  userId: number;
  amountCents: number;
  baseAmountCents: number;
  percentage: number | null;
}

/**
 * Scale an array of integer cent shares proportionally so the scaled integer shares
 * ALWAYS sum to exactly `targetTotalCents` (largest-remainder method).
 */
function scaleSharesToBase(
  sharesCents: number[],
  originalTotalCents: number,
  targetTotalCents: number
): number[] {
  if (sharesCents.length === 0) return [];
  if (originalTotalCents === targetTotalCents) return [...sharesCents];
  if (originalTotalCents === 0) return sharesCents.map(() => 0);

  const scaled = sharesCents.map((share, idx) => {
    const exact = (share / originalTotalCents) * targetTotalCents;
    const floored = Math.floor(exact);
    return { idx, floored, remainder: exact - floored };
  });

  const sumFloored = scaled.reduce((acc, s) => acc + s.floored, 0);
  let leftover = targetTotalCents - sumFloored;

  const byRemainder = [...scaled].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < byRemainder.length && leftover > 0; i++) {
    byRemainder[i].floored += 1;
    leftover -= 1;
  }

  return scaled.sort((a, b) => a.idx - b.idx).map((s) => s.floored);
}

/**
 * Compute exact integer-cent split rows for ALL split types (`equal`, `custom`, `percentage`).
 * Guarantees:
 * - sum(row.amountCents) === amountCents
 * - sum(row.baseAmountCents) === baseAmountCents
 */
export function computeExpenseSplits(params: {
  amountCents: number;
  baseAmountCents: number;
  splitType: 'equal' | 'custom' | 'percentage';
  participantIds?: number[];
  allMemberIds: number[];
  splits?: { userId: number; amountCents?: number; percentage?: number }[];
}): { ok: true; rows: ComputedSplitRow[] } | { ok: false; error: string } {
  const { amountCents, baseAmountCents, splitType, participantIds, allMemberIds, splits } =
    params;

  if (splitType === 'equal') {
    const targets =
      participantIds && participantIds.length > 0
        ? Array.from(new Set(participantIds))
        : allMemberIds;

    if (targets.length === 0) {
      return { ok: false, error: 'At least one participant is required' };
    }

    const amounts = splitEvenly(amountCents, targets.length);
    const baseAmounts = splitEvenly(baseAmountCents, targets.length);

    return {
      ok: true,
      rows: targets.map((userId, idx) => ({
        userId,
        amountCents: amounts[idx],
        baseAmountCents: baseAmounts[idx],
        percentage: null,
      })),
    };
  }

  if (splitType === 'custom') {
    if (!splits || splits.length === 0) {
      return { ok: false, error: 'Custom split requires splits' };
    }
    const check = validateCustomSplit(
      amountCents,
      splits.map((s) => ({ userId: s.userId, amountCents: s.amountCents ?? 0 }))
    );
    if (!check.valid) return { ok: false, error: check.error };

    const baseAmounts = scaleSharesToBase(
      check.data.map((s) => s.amountCents),
      amountCents,
      baseAmountCents
    );

    return {
      ok: true,
      rows: check.data.map((s, idx) => ({
        userId: s.userId,
        amountCents: s.amountCents,
        baseAmountCents: baseAmounts[idx],
        percentage: null,
      })),
    };
  }

  // percentage
  if (!splits || splits.length === 0) {
    return { ok: false, error: 'Percentage split requires splits' };
  }
  const check = validatePercentageSplit(
    amountCents,
    splits.map((s) => ({ userId: s.userId, percentage: s.percentage ?? 0 }))
  );
  if (!check.valid) return { ok: false, error: check.error };

  const baseAmounts = scaleSharesToBase(
    check.data.map((s) => s.amountCents),
    amountCents,
    baseAmountCents
  );

  return {
    ok: true,
    rows: check.data.map((s, idx) => ({
      userId: s.userId,
      amountCents: s.amountCents,
      baseAmountCents: baseAmounts[idx],
      percentage: s.percentage,
    })),
  };
}
