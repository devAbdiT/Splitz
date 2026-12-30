import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  expenseAudits,
  expenses,
  settlements,
  tripMembers,
  trips,
  users,
} from '@/src/db/schema';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { apiError, requireUser } from '@/src/lib/trip-access';
import { formatMoney } from '@/lib/money';

function relativeTime(date: Date): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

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

    const [recentExpenses, recentAudits, recentSettlements] = await Promise.all([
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
        .limit(30),
      db
        .select({
          id: expenseAudits.id,
          tripId: expenses.tripId,
          expenseDesc: expenses.description,
          changeType: expenseAudits.changeType,
          at: expenseAudits.at,
          actorName: users.name,
          actorEmail: users.email,
        })
        .from(expenseAudits)
        .innerJoin(expenses, eq(expenseAudits.expenseId, expenses.id))
        .innerJoin(users, eq(expenseAudits.changedById, users.id))
        .where(
          and(
            inArray(expenses.tripId, tripIds),
            inArray(expenseAudits.changeType, ['update', 'delete'])
          )
        )
        .orderBy(desc(expenseAudits.at))
        .limit(20),
      db
        .select({
          id: settlements.id,
          tripId: settlements.tripId,
          amountCents: settlements.amountCents,
          status: settlements.status,
          settledAt: settlements.settledAt,
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
        })
        .from(settlements)
        .where(inArray(settlements.tripId, tripIds))
        .orderBy(desc(settlements.id))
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
      ...recentExpenses.map((e) => {
        const actor = e.actorName || e.actorEmail.split('@')[0];
        const ts = e.createdAt || new Date();
        const curr = e.currency || tripMap[e.tripId]?.baseCurrency || 'USD';
        return {
          id: `exp-${e.id}`,
          type: 'expense' as const,
          tripId: e.tripId,
          tripName: tripMap[e.tripId]?.tripName || 'Trip',
          title: `${actor} added ${e.description}`,
          subtitle: tripMap[e.tripId]?.tripName || 'Trip',
          amountCents: e.amountCents,
          currency: curr,
          category: e.category || 'General',
          timestamp: ts.toISOString(),
          relativeTime: relativeTime(ts),
        };
      }),
      ...recentAudits.map((a) => {
        const actor = a.actorName || a.actorEmail.split('@')[0];
        const ts = a.at || new Date();
        const verb = a.changeType === 'delete' ? 'deleted' : 'edited';
        return {
          id: `aud-${a.id}`,
          type: 'audit' as const,
          tripId: a.tripId,
          tripName: tripMap[a.tripId]?.tripName || 'Trip',
          title: `${actor} ${verb} ${a.expenseDesc}`,
          subtitle: tripMap[a.tripId]?.tripName || 'Trip',
          amountCents: 0,
          currency: tripMap[a.tripId]?.baseCurrency || 'USD',
          category: 'General',
          timestamp: ts.toISOString(),
          relativeTime: relativeTime(ts),
        };
      }),
      ...recentSettlements.map((s) => {
        const from = userMap[s.fromUserId];
        const to = userMap[s.toUserId];
        const fromName = from?.name || from?.email.split('@')[0] || 'Member';
        const toName = to?.name || to?.email.split('@')[0] || 'Member';
        const curr = tripMap[s.tripId]?.baseCurrency || 'USD';
        const ts = s.settledAt || new Date();
        return {
          id: `set-${s.id}`,
          type: 'settlement' as const,
          tripId: s.tripId,
          tripName: tripMap[s.tripId]?.tripName || 'Trip',
          title: `${fromName} paid ${toName} ${formatMoney(s.amountCents, curr)}`,
          subtitle:
            s.status === 'pending'
              ? `Pending • ${tripMap[s.tripId]?.tripName || 'Trip'}`
              : tripMap[s.tripId]?.tripName || 'Trip',
          amountCents: s.amountCents,
          currency: curr,
          category: 'General',
          timestamp: ts.toISOString(),
          relativeTime: relativeTime(ts),
        };
      }),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return NextResponse.json({ items });
  } catch (error) {
    console.error('Error fetching activity:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
