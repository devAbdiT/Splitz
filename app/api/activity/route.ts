import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenses,
  settlements,
  tripMembers,
  trips,
  users,
} from '@/src/db/schema';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { apiError, requireUser } from '@/src/lib/trip-access';

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  try {
    const memberTrips = await db
      .select({
        tripId: trips.id,
        tripName: trips.name,
        baseCurrency: trips.baseCurrency,
      })
      .from(tripMembers)
      .innerJoin(trips, eq(tripMembers.tripId, trips.id))
      .where(and(eq(tripMembers.userId, auth.user.id), isNull(trips.archivedAt)));

    if (memberTrips.length === 0) {
      return NextResponse.json({ items: [] });
    }

    const tripMap = Object.fromEntries(memberTrips.map((t) => [t.tripId, t]));
    const tripIds = memberTrips.map((t) => t.tripId);

    const [recentExpenses, recentSettlements] = await Promise.all([
      db
        .select({
          id: expenses.id,
          tripId: expenses.tripId,
          description: expenses.description,
          amountCents: expenses.amountCents,
          category: expenses.category,
          currency: expenses.currency,
          createdAt: expenses.createdAt,
          actorName: users.name,
          actorEmail: users.email,
        })
        .from(expenses)
        .innerJoin(users, eq(expenses.paidById, users.id))
        .where(and(inArray(expenses.tripId, tripIds), isNull(expenses.deletedAt)))
        .orderBy(desc(expenses.createdAt))
        .limit(40),
      db
        .select({
          id: settlements.id,
          tripId: settlements.tripId,
          amountCents: settlements.amountCents,
          settledAt: settlements.settledAt,
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
        })
        .from(settlements)
        .where(and(inArray(settlements.tripId, tripIds), eq(settlements.status, 'settled')))
        .orderBy(desc(settlements.settledAt))
        .limit(20),
    ]);

    const userIds = Array.from(
      new Set(recentSettlements.flatMap((s) => [s.fromUserId, s.toUserId]))
    );
    const settlementUsers =
      userIds.length > 0
        ? await db
            .select({ id: users.id, name: users.name, email: users.email })
            .from(users)
            .where(inArray(users.id, userIds))
        : [];
    const userMap = Object.fromEntries(settlementUsers.map((u) => [u.id, u]));

    const items = [
      ...recentExpenses.map((e) => ({
        id: `exp-${e.id}`,
        type: 'expense' as const,
        tripId: e.tripId,
        tripName: tripMap[e.tripId]?.tripName || 'Trip',
        title: e.description,
        subtitle: `${e.actorName || e.actorEmail.split('@')[0]} paid`,
        amountCents: e.amountCents,
        currency: e.currency || tripMap[e.tripId]?.baseCurrency || 'USD',
        category: e.category || 'General',
        timestamp: e.createdAt?.toISOString() || new Date().toISOString(),
      })),
      ...recentSettlements.map((s) => {
        const from = userMap[s.fromUserId];
        const to = userMap[s.toUserId];
        return {
          id: `set-${s.id}`,
          type: 'settlement' as const,
          tripId: s.tripId,
          tripName: tripMap[s.tripId]?.tripName || 'Trip',
          title: 'Payment recorded',
          subtitle: `${from?.name || 'Member'} paid ${to?.name || 'Member'}`,
          amountCents: s.amountCents,
          currency: tripMap[s.tripId]?.baseCurrency || 'USD',
          category: 'General',
          timestamp: s.settledAt?.toISOString() || new Date().toISOString(),
        };
      }),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return NextResponse.json({ items });
  } catch (error) {
    console.error('Error fetching activity:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
