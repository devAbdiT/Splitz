import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { expenses, expenseSplits, tripMembers, users, settlements } from '@/src/db/schema';
import { eq, and } from 'drizzle-orm';
import { apiError, parseTripId, requireTripMember } from '@/src/lib/trip-access';

interface BalanceUser {
  id: number;
  name: string | null;
  email: string;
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
    // 1. Get all members in the trip so members with $0 balance are still included.
    const members = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(tripMembers)
      .innerJoin(users, eq(tripMembers.userId, users.id))
      .where(eq(tripMembers.tripId, parsedId.tripId));

    const balanceMap: Record<number, MemberBalance> = {};
    for (const m of members) {
      balanceMap[m.id] = {
        user: m,
        netBalanceCents: 0,
        totalPaidCents: 0,
        totalOwedCents: 0,
      };
    }

    // 2. Fetch all expenses for this trip.
    const tripExpenses = await db
      .select({
        paidById: expenses.paidById,
        amountCents: expenses.amountCents,
      })
      .from(expenses)
      .where(eq(expenses.tripId, parsedId.tripId));

    // 3. Fetch all expense splits for this trip.
    const tripSplits = await db
      .select({
        userId: expenseSplits.userId,
        amountCents: expenseSplits.amountCents,
      })
      .from(expenseSplits)
      .innerJoin(expenses, eq(expenseSplits.expenseId, expenses.id))
      .where(eq(expenses.tripId, parsedId.tripId));

    // 4. Fetch all completed (settled) settlements for this trip.
    const tripSettlements = await db
      .select({
        fromUserId: settlements.fromUserId,
        toUserId: settlements.toUserId,
        amountCents: settlements.amountCents,
      })
      .from(settlements)
      .where(
        and(eq(settlements.tripId, parsedId.tripId), eq(settlements.status, 'settled'))
      );

    // Every calculation below uses pure INTEGER CENTS — no floating-point errors.
    for (const ex of tripExpenses) {
      if (balanceMap[ex.paidById]) {
        balanceMap[ex.paidById].totalPaidCents += ex.amountCents;
        balanceMap[ex.paidById].netBalanceCents += ex.amountCents;
      }
    }

    for (const split of tripSplits) {
      if (balanceMap[split.userId]) {
        balanceMap[split.userId].totalOwedCents += split.amountCents;
        balanceMap[split.userId].netBalanceCents -= split.amountCents;
      }
    }

    for (const st of tripSettlements) {
      if (balanceMap[st.fromUserId]) {
        // Payer settled part of their debt, so their balance moves toward zero / positive.
        balanceMap[st.fromUserId].netBalanceCents += st.amountCents;
      }
      if (balanceMap[st.toUserId]) {
        // Receiver got paid back, so what they are owed decreases.
        balanceMap[st.toUserId].netBalanceCents -= st.amountCents;
      }
    }

    // Greedy debt simplification: repeatedly match the biggest debtor with the biggest creditor.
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

    return NextResponse.json({
      balances: Object.values(balanceMap),
      proposedSettlements,
    });
  } catch (error) {
    console.error('Error fetching balances:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
