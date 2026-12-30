/**
 * Pure trip insights helper (integer cents only — zero DB or React imports).
 */

export interface InsightsExpenseInput {
  id: number;
  date: string; // YYYY-MM-DD
  category: string | null;
  paidById: number;
  baseAmountCents: number;
}

export interface InsightsMemberInput {
  id: number;
  name: string | null;
  email: string;
}

export interface InsightsSplitInput {
  userId: number;
  baseAmountCents: number;
}

export interface CategoryTotal {
  category: string;
  amountCents: number;
  percentage: number;
}

export interface MemberTotal {
  userId: number;
  name: string;
  paidCents: number;
  owedCents: number;
  netCents: number;
}

export interface DailyTotal {
  date: string;
  amountCents: number;
}

export interface TripInsights {
  totalSpentCents: number;
  expenseCount: number;
  categoryTotals: CategoryTotal[];
  memberTotals: MemberTotal[];
  dailyTotals: DailyTotal[];
}

export function computeTripInsights(
  members: InsightsMemberInput[],
  expenses: InsightsExpenseInput[],
  splits: InsightsSplitInput[],
  netBalanceMap?: Map<number, number>
): TripInsights {
  const totalSpentCents = expenses.reduce((sum, e) => sum + e.baseAmountCents, 0);

  // Category totals
  const catMap = new Map<string, number>();
  for (const ex of expenses) {
    const cat = ex.category || 'General';
    catMap.set(cat, (catMap.get(cat) || 0) + ex.baseAmountCents);
  }
  const categoryTotals: CategoryTotal[] = Array.from(catMap.entries())
    .map(([category, amountCents]) => ({
      category,
      amountCents,
      percentage: totalSpentCents > 0 ? Math.round((amountCents / totalSpentCents) * 100) : 0,
    }))
    .sort((a, b) => b.amountCents - a.amountCents);

  // Per-member totals
  const paidMap = new Map<number, number>();
  const owedMap = new Map<number, number>();
  for (const ex of expenses) {
    paidMap.set(ex.paidById, (paidMap.get(ex.paidById) || 0) + ex.baseAmountCents);
  }
  for (const sp of splits) {
    owedMap.set(sp.userId, (owedMap.get(sp.userId) || 0) + sp.baseAmountCents);
  }

  const memberTotals: MemberTotal[] = members
    .map((m) => {
      const paidCents = paidMap.get(m.id) || 0;
      const owedCents = owedMap.get(m.id) || 0;
      const netCents = netBalanceMap ? (netBalanceMap.get(m.id) ?? 0) : paidCents - owedCents;
      return {
        userId: m.id,
        name: m.name || m.email.split('@')[0] || 'Member',
        paidCents,
        owedCents,
        netCents,
      };
    })
    .sort((a, b) => b.paidCents - a.paidCents);

  // Daily totals (sorted chronologically)
  const dayMap = new Map<string, number>();
  for (const ex of expenses) {
    dayMap.set(ex.date, (dayMap.get(ex.date) || 0) + ex.baseAmountCents);
  }
  const dailyTotals: DailyTotal[] = Array.from(dayMap.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, amountCents]) => ({ date, amountCents }));

  return {
    totalSpentCents,
    expenseCount: expenses.length,
    categoryTotals,
    memberTotals,
    dailyTotals,
  };
}
