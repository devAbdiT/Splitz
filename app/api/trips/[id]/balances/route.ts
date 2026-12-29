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

interface BalanceUser {
  id: number;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}

interface MemberBalance {
  user: BalanceUser;
  netBalanceCents: number;
  totalPaidCents: number;
  totalOwedCents: number;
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
    const balanceMap: Record<number, MemberBalance> = {};
    for (const m of members) {
      userById[m.id] = m;
      balanceMap[m.id] = {
        user: m,
        netBalanceCents: 0,
        totalPaidCents: 0,
        totalOwedCents: 0,
      };
    }

    // All balances are computed in the trip's base currency using baseAmountCents,
    // and ignore soft-deleted expenses (deletedAt IS NULL).
    const [tripExpenses, tripSplits, tripSettlements] = await Promise.all([
      db
        .select({
          paidById: expenses.paidById,
          baseAmountCents: expenses.baseAmountCents,
        })
        .from(expenses)
        .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt))),
      db
        .select({
          userId: expenseSplits.userId,
          baseAmountCents: expenseSplits.baseAmountCents,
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
        .where(and(eq(settlements.tripId, parsedId.tripId), eq(settlements.status, 'settled')))
        .orderBy(desc(settlements.settledAt)),
    ]);

    for (const ex of tripExpenses) {
      if (balanceMap[ex.paidById]) {
        balanceMap[ex.paidById].totalPaidCents += ex.baseAmountCents;
        balanceMap[ex.paidById].netBalanceCents += ex.baseAmountCents;
      }
    }

    for (const split of tripSplits) {
      if (balanceMap[split.userId]) {
        balanceMap[split.userId].totalOwedCents += split.baseAmountCents;
        balanceMap[split.userId].netBalanceCents -= split.baseAmountCents;
      }
    }

    for (const st of tripSettlements) {
      if (balanceMap[st.fromUserId]) {
        balanceMap[st.fromUserId].netBalanceCents += st.amountCents;
      }
      if (balanceMap[st.toUserId]) {
        balanceMap[st.toUserId].netBalanceCents -= st.amountCents;
      }
    }

    const debtors: { id: number; amountCents: number }[] = [];
    const creditors: { id: number; amountCents: number }[] = [];

    for (const b of Object.values(balanceMap)) {
      if (b.netBalanceCents < 0) {
        debtors.push({ id: b.user.id, amountCents: Math.abs(b.netBalanceCents) });
      } else if (b.netBalanceCents > 0) {
        creditors.push({ id: b.user.id, amountCents: b.netBalanceCents });
      }
    }

    debtors.sort((a, b) => b.amountCents - a.amountCents);
    creditors.sort((a, b) => b.amountCents - a.amountCents);

    const proposedSettlements: {
      fromUser: BalanceUser;
      toUser: BalanceUser;
      amountCents: number;
    }[] = [];

    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const debtor = debtors[i];
      const creditor = creditors[j];
      const transferCents = Math.min(debtor.amountCents, creditor.amountCents);

      if (transferCents > 0) {
        proposedSettlements.push({
          fromUser: balanceMap[debtor.id].user,
          toUser: balanceMap[creditor.id].user,
          amountCents: transferCents,
        });
      }

      debtor.amountCents -= transferCents;
      creditor.amountCents -= transferCents;

      if (debtor.amountCents === 0) i++;
      if (creditor.amountCents === 0) j++;
    }

    const history = tripSettlements.map((st) => ({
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
    }));

    return NextResponse.json({
      balances: Object.values(balanceMap),
      proposedSettlements,
      settlementHistory: history,
      currentUserId: access.user.id,
    });
  } catch (error) {
    console.error('Error fetching balances:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
