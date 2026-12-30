/**
 * Pure Settlement Engine (integer cents only — zero DB or React dependencies).
 *
 * Plain-language overview:
 * 1. Each person's net balance is:
 *      (total they paid for expenses)
 *    - (total of their expense shares)
 *    + (settled payments they sent)
 *    - (settled payments they received)
 *    Positive = they are owed money. Negative = they owe money.
 *    Because every expense is split exactly in integer cents, all balances sum to 0.
 *
 * 2. To settle everyone up with as few payments as possible, we support:
 *    - greedy:  repeatedly match the largest debtor with the largest creditor.
 *               Very fast, always valid, usually near-optimal.
 *    - optimal: DFS backtracking that finds the TRUE minimum number of transfers.
 *               Uses a strict time/node budget and falls back to greedy for
 *               large groups (> 12 non-zero balances) or if the budget expires.
 */

export interface BalanceExpenseInput {
  paidById: number;
  amountCents: number;
}

export interface BalanceSplitInput {
  userId: number;
  amountCents: number;
}

export interface BalanceSettlementInput {
  fromUserId: number;
  toUserId: number;
  amountCents: number;
  status: string;
}

export interface Transfer {
  fromUserId: number;
  toUserId: number;
  amountCents: number;
}

export interface SettlementPlan {
  transfers: Transfer[];
  strategy: 'optimal' | 'greedy';
  transferCount: number;
  /** Worst-case count if every debtor paid every creditor directly. */
  baselineCount: number;
  /** How many payments were eliminated compared to baselineCount. */
  savedCount: number;
  /** True when optimal search fell back to greedy due to group size or time/node budget. */
  fallbackReason?: 'group_too_large' | 'budget_exceeded';
}

export interface SettlementOptions {
  /** Max time (ms) allowed for optimal DFS backtracking before falling back to greedy. */
  timeBudgetMs?: number;
  /** Max DFS nodes allowed before falling back to greedy. */
  nodeBudget?: number;
  /** Skip optimal search when more than this many people have non-zero balances. */
  maxOptimalParticipants?: number;
}

const DEFAULT_TIME_BUDGET_MS = 200;
const DEFAULT_NODE_BUDGET = 250_000;
const DEFAULT_MAX_OPTIMAL_PARTICIPANTS = 12;

/**
 * Compute each member's net balance in integer cents.
 * Only settlements with status === 'settled' affect balances.
 */
export function computeBalances(
  memberIds: number[],
  expenses: BalanceExpenseInput[],
  splits: BalanceSplitInput[],
  settlements: BalanceSettlementInput[]
): Map<number, number> {
  const balances = new Map<number, number>();
  for (const id of memberIds) {
    balances.set(id, 0);
  }

  for (const ex of expenses) {
    balances.set(ex.paidById, (balances.get(ex.paidById) ?? 0) + ex.amountCents);
  }

  for (const sp of splits) {
    balances.set(sp.userId, (balances.get(sp.userId) ?? 0) - sp.amountCents);
  }

  for (const st of settlements) {
    if (st.status !== 'settled') continue;
    // Payer sent money to reduce their debt -> balance increases.
    balances.set(st.fromUserId, (balances.get(st.fromUserId) ?? 0) + st.amountCents);
    // Receiver got paid back -> what they are owed decreases.
    balances.set(st.toUserId, (balances.get(st.toUserId) ?? 0) - st.amountCents);
  }

  return balances;
}

/**
 * Greedy settlement strategy:
 * Repeatedly pair the biggest debtor with the biggest creditor and transfer
 * the smaller of the two amounts.
 */
export function computeGreedyTransfers(balances: Map<number, number>): Transfer[] {
  const debtors: { userId: number; amountCents: number }[] = [];
  const creditors: { userId: number; amountCents: number }[] = [];

  for (const [userId, net] of balances.entries()) {
    if (net < 0) debtors.push({ userId, amountCents: Math.abs(net) });
    else if (net > 0) creditors.push({ userId, amountCents: net });
  }

  debtors.sort((a, b) => b.amountCents - a.amountCents || a.userId - b.userId);
  creditors.sort((a, b) => b.amountCents - a.amountCents || a.userId - b.userId);

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amountCents = Math.min(debtor.amountCents, creditor.amountCents);

    if (amountCents > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountCents,
      });
    }

    debtor.amountCents -= amountCents;
    creditor.amountCents -= amountCents;

    if (debtor.amountCents === 0) i++;
    if (creditor.amountCents === 0) j++;
  }

  return transfers;
}

/**
 * Compute the settlement plan using optimal DFS backtracking when feasible,
 * otherwise cleanly falling back to greedy.
 */
export function computeSettlementPlan(
  balances: Map<number, number>,
  options: SettlementOptions = {}
): SettlementPlan {
  const timeBudgetMs = options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS;
  const nodeBudget = options.nodeBudget ?? DEFAULT_NODE_BUDGET;
  const maxOptimal = options.maxOptimalParticipants ?? DEFAULT_MAX_OPTIMAL_PARTICIPANTS;

  const nonZero = Array.from(balances.entries())
    .filter(([, net]) => net !== 0)
    .map(([userId, net]) => ({ userId, net }));

  const debtorCount = nonZero.filter((p) => p.net < 0).length;
  const creditorCount = nonZero.filter((p) => p.net > 0).length;
  const baselineCount = debtorCount * creditorCount;

  // Already balanced or single entry
  if (nonZero.length <= 1) {
    return {
      transfers: [],
      strategy: 'optimal',
      transferCount: 0,
      baselineCount,
      savedCount: 0,
    };
  }

  // Always compute greedy first as both our fallback and upper bound for pruning.
  const greedyTransfers = computeGreedyTransfers(balances);

  if (nonZero.length > maxOptimal) {
    return {
      transfers: greedyTransfers,
      strategy: 'greedy',
      transferCount: greedyTransfers.length,
      baselineCount,
      savedCount: Math.max(0, baselineCount - greedyTransfers.length),
      fallbackReason: 'group_too_large',
    };
  }

  // First extract exact opposite pairs (e.g. -500 and +500).
  // Canceling them directly is provably part of an optimal solution and shrinks the search space.
  const matchedTransfers: Transfer[] = [];
  const used = new Array<boolean>(nonZero.length).fill(false);

  for (let i = 0; i < nonZero.length; i++) {
    if (used[i]) continue;
    for (let j = i + 1; j < nonZero.length; j++) {
      if (used[j]) continue;
      if (nonZero[i].net + nonZero[j].net === 0) {
        const a = nonZero[i];
        const b = nonZero[j];
        matchedTransfers.push({
          fromUserId: a.net < 0 ? a.userId : b.userId,
          toUserId: a.net < 0 ? b.userId : a.userId,
          amountCents: Math.abs(a.net),
        });
        used[i] = true;
        used[j] = true;
        break;
      }
    }
  }

  const remaining = nonZero
    .filter((_, idx) => !used[idx])
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));

  if (remaining.length === 0) {
    return {
      transfers: matchedTransfers,
      strategy: 'optimal',
      transferCount: matchedTransfers.length,
      baselineCount,
      savedCount: Math.max(0, baselineCount - matchedTransfers.length),
    };
  }

  const ids = remaining.map((r) => r.userId);
  const nets = remaining.map((r) => r.net);

  let bestTransfers: Transfer[] = greedyTransfers;
  let bestCount = greedyTransfers.length;
  let nodesVisited = 0;
  let budgetExceeded = false;
  const startTime = Date.now();
  const currentPath: Transfer[] = [];

  function dfs(start: number, count: number) {
    if (budgetExceeded) return;

    // Skip already-settled people.
    while (start < nets.length && nets[start] === 0) {
      start++;
    }

    if (start === nets.length) {
      if (count < bestCount) {
        bestCount = count;
        bestTransfers = [...matchedTransfers, ...currentPath];
      }
      return;
    }

    // Prune: even if every remaining transfer settled optimally, can we beat bestCount?
    if (matchedTransfers.length + count >= bestCount) {
      return;
    }

    nodesVisited++;
    if (nodesVisited > nodeBudget || (nodesVisited & 1023) === 0 && Date.now() - startTime > timeBudgetMs) {
      budgetExceeded = true;
      return;
    }

    const fromNet = nets[start];
    const triedValues = new Set<number>();

    for (let i = start + 1; i < nets.length; i++) {
      const toNet = nets[i];
      // Only pair people with opposite signs (one debtor with one creditor).
      if (fromNet * toNet >= 0) continue;
      // Avoid exploring duplicate states with identical balance values.
      if (triedValues.has(toNet)) continue;
      triedValues.add(toNet);

      // Move all of `fromNet` onto `toNet` (canceling `start` out completely).
      nets[i] = toNet + fromNet;
      currentPath.push(
        fromNet < 0
          ? { fromUserId: ids[start], toUserId: ids[i], amountCents: Math.abs(fromNet) }
          : { fromUserId: ids[i], toUserId: ids[start], amountCents: Math.abs(fromNet) }
      );

      dfs(start + 1, count + 1);

      currentPath.pop();
      nets[i] = toNet;

      // Exact cancellation between start and i is always optimal at this step.
      if (toNet + fromNet === 0) break;
      if (budgetExceeded) return;
    }
  }

  // Only update bestCount if matchedTransfers + DFS can beat greedy.
  const greedyAfterMatched = matchedTransfers.length + greedyTransfers.length;
  bestCount = Math.min(greedyTransfers.length, greedyAfterMatched);
  dfs(0, 0);

  if (budgetExceeded) {
    return {
      transfers: greedyTransfers,
      strategy: 'greedy',
      transferCount: greedyTransfers.length,
      baselineCount,
      savedCount: Math.max(0, baselineCount - greedyTransfers.length),
      fallbackReason: 'budget_exceeded',
    };
  }

  return {
    transfers: bestTransfers,
    strategy: 'optimal',
    transferCount: bestTransfers.length,
    baselineCount,
    savedCount: Math.max(0, baselineCount - bestTransfers.length),
  };
}
