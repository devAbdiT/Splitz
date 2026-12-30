import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenses,
  expenseSplits,
  settlements,
  tripMembers,
  users,
} from '@/src/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { apiError, parseTripId, requireTripMember } from '@/src/lib/trip-access';
import { computeBalances } from '@/lib/settlement';
import { computeTripInsights } from '@/lib/insights';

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
    const [members, tripExpenses, tripSplits, tripSettlements] = await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
        })
        .from(tripMembers)
        .innerJoin(users, eq(tripMembers.userId, users.id))
        .where(eq(tripMembers.tripId, parsedId.tripId)),
      db
        .select({
          id: expenses.id,
          date: expenses.date,
          category: expenses.category,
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
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
          amountCents: settlements.amountCents,
          status: settlements.status,
        })
        .from(settlements)
        .where(eq(settlements.tripId, parsedId.tripId)),
    ]);

    const netMap = computeBalances(
      members.map((m) => m.id),
      tripExpenses.map((e) => ({ paidById: e.paidById, amountCents: e.baseAmountCents })),
      tripSplits.map((s) => ({ userId: s.userId, amountCents: s.baseAmountCents })),
      tripSettlements
    );

    const insights = computeTripInsights(members, tripExpenses, tripSplits, netMap);

    return NextResponse.json({
      currency: access.trip.baseCurrency || 'USD',
      ...insights,
    });
  } catch (error) {
    console.error('Error computing insights:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
