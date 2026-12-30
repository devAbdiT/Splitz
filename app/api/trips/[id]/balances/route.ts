import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenses,
  expenseSplits,
  tripMembers,
  users,
  settlements,
} from '@/src/db/schema';
import { eq, and, desc, isNull } from 'drizzle-orm';
import { apiError, parseTripId, requireTripMember } from '@/src/lib/trip-access';
import { computeBalances, computeSettlementPlan } from '@/lib/settlement';

interface BalanceUser {
  id: number;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  try {
    const members = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      })
      .from(tripMembers)
      .innerJoin(users, eq(tripMembers.userId, users.id))
      .where(eq(tripMembers.tripId, parsedId.tripId));

    const userById: Record<number, BalanceUser> = {};
    const paidByMap: Record<number, number> = {};
    const owedByMap: Record<number, number> = {};

    for (const m of members) {
      userById[m.id] = m;
      paidByMap[m.id] = 0;
      owedByMap[m.id] = 0;
    }

    const [tripExpenses, tripSplits, allSettlements] = await Promise.all([
      db
        .select({
          paidById: expenses.paidById,
          amountCents: expenses.baseAmountCents,
        })
        .from(expenses)
        .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt))),
      db
        .select({
          userId: expenseSplits.userId,
          amountCents: expenseSplits.baseAmountCents,
        })
        .from(expenseSplits)
        .innerJoin(expenses, eq(expenseSplits.expenseId, expenses.id))
        .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt))),
      db
        .select({
          id: settlements.id,
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
          amountCents: settlements.amountCents,
          status: settlements.status,
          settledAt: settlements.settledAt,
          note: settlements.note,
        })
        .from(settlements)
        .where(eq(settlements.tripId, parsedId.tripId))
        .orderBy(desc(settlements.id)),
    ]);

    for (const ex of tripExpenses) {
      if (ex.paidById in paidByMap) paidByMap[ex.paidById] += ex.amountCents;
    }
    for (const sp of tripSplits) {
      if (sp.userId in owedByMap) owedByMap[sp.userId] += sp.amountCents;
    }

    // Use the pure settlement engine (integer cents only; pending rows ignored in balances).
    const netMap = computeBalances(
      members.map((m) => m.id),
      tripExpenses,
      tripSplits,
      allSettlements
    );
    const plan = computeSettlementPlan(netMap);

    const balances = members.map((m) => ({
      user: m,
      netBalanceCents: netMap.get(m.id) ?? 0,
      totalPaidCents: paidByMap[m.id] ?? 0,
      totalOwedCents: owedByMap[m.id] ?? 0,
    }));

    const proposedSettlements = plan.transfers.map((t) => ({
      fromUser: userById[t.fromUserId],
      toUser: userById[t.toUserId],
      amountCents: t.amountCents,
    }));

    const mapSettlement = (st: (typeof allSettlements)[number]) => ({
      id: st.id,
      amountCents: st.amountCents,
      status: st.status,
      settledAt: st.settledAt,
      note: st.note,
      fromUser: userById[st.fromUserId] || {
        id: st.fromUserId,
        name: 'Member',
        email: '',
        avatarUrl: null,
      },
      toUser: userById[st.toUserId] || {
        id: st.toUserId,
        name: 'Member',
        email: '',
        avatarUrl: null,
      },
    });

    const settlementHistory = allSettlements.map(mapSettlement);
    const pendingSettlements = settlementHistory.filter((s) => s.status === 'pending');

    return NextResponse.json({
      balances,
      proposedSettlements,
      pendingSettlements,
      settlementHistory,
      plan: {
        strategy: plan.strategy,
        transferCount: plan.transferCount,
        baselineCount: plan.baselineCount,
        savedCount: plan.savedCount,
        fallbackReason: plan.fallbackReason,
      },
      currentUserId: access.user.id,
    });
  } catch (error) {
    console.error('Error fetching balances:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
