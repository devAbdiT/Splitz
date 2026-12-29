import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import {
  trips,
  tripMembers,
  users,
  expenses,
  expenseSplits,
  settlements,
} from '@/src/db/schema';
import { eq, and, isNull, isNotNull, desc, inArray } from 'drizzle-orm';
import { apiError, requireUser } from '@/src/lib/trip-access';
import { createTripSchema, formatZodError } from '@/lib/schemas';

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  const showArchived = req.nextUrl.searchParams.get('archived') === '1';

  try {
    const userTrips = await db
      .select({
        id: trips.id,
        name: trips.name,
        description: trips.description,
        type: trips.type,
        coverImageUrl: trips.coverImageUrl,
        baseCurrency: trips.baseCurrency,
        archivedAt: trips.archivedAt,
        createdAt: trips.createdAt,
        role: tripMembers.role,
      })
      .from(trips)
      .innerJoin(tripMembers, eq(trips.id, tripMembers.tripId))
      .where(
        and(
          eq(tripMembers.userId, auth.user.id),
          showArchived ? isNotNull(trips.archivedAt) : isNull(trips.archivedAt)
        )
      )
      .orderBy(desc(trips.createdAt));

    if (userTrips.length === 0) {
      return NextResponse.json({ trips: [], summary: { owedCents: 0, oweCents: 0 } });
    }

    const tripIds = userTrips.map((t) => t.id);

    // Fetch member previews for all returned trips
    const memberRows = await db
      .select({
        tripId: tripMembers.tripId,
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      })
      .from(tripMembers)
      .innerJoin(users, eq(tripMembers.userId, users.id))
      .where(inArray(tripMembers.tripId, tripIds));

    // Fetch expenses, splits, and settled settlements for accurate per-trip net balance
    const [allExpenses, allSplits, allSettlements] = await Promise.all([
      db
        .select({
          tripId: expenses.tripId,
          paidById: expenses.paidById,
          amountCents: expenses.baseAmountCents,
        })
        .from(expenses)
        .where(and(inArray(expenses.tripId, tripIds), isNull(expenses.deletedAt))),
      db
        .select({
          tripId: expenses.tripId,
          userId: expenseSplits.userId,
          amountCents: expenseSplits.baseAmountCents,
        })
        .from(expenseSplits)
        .innerJoin(expenses, eq(expenseSplits.expenseId, expenses.id))
        .where(and(inArray(expenses.tripId, tripIds), isNull(expenses.deletedAt))),
      db
        .select({
          tripId: settlements.tripId,
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
          amountCents: settlements.amountCents,
        })
        .from(settlements)
        .where(and(inArray(settlements.tripId, tripIds), eq(settlements.status, 'settled'))),
    ]);

    const balanceByTrip: Record<number, number> = {};
    for (const id of tripIds) balanceByTrip[id] = 0;

    for (const ex of allExpenses) {
      if (ex.paidById === auth.user.id) {
        balanceByTrip[ex.tripId] += ex.amountCents;
      }
    }
    for (const sp of allSplits) {
      if (sp.userId === auth.user.id) {
        balanceByTrip[sp.tripId] -= sp.amountCents;
      }
    }
    for (const st of allSettlements) {
      if (st.fromUserId === auth.user.id) {
        balanceByTrip[st.tripId] += st.amountCents;
      }
      if (st.toUserId === auth.user.id) {
        balanceByTrip[st.tripId] -= st.amountCents;
      }
    }

    const membersByTrip: Record<
      number,
      { id: number; name: string | null; email: string; avatarUrl: string | null }[]
    > = {};
    for (const row of memberRows) {
      if (!membersByTrip[row.tripId]) membersByTrip[row.tripId] = [];
      membersByTrip[row.tripId].push({
        id: row.id,
        name: row.name,
        email: row.email,
        avatarUrl: row.avatarUrl,
      });
    }

    let owedCents = 0;
    let oweCents = 0;

    const enriched = userTrips.map((trip) => {
      const myBalanceCents = balanceByTrip[trip.id] || 0;
      if (myBalanceCents > 0) owedCents += myBalanceCents;
      if (myBalanceCents < 0) oweCents += Math.abs(myBalanceCents);

      return {
        ...trip,
        myBalanceCents,
        members: membersByTrip[trip.id] || [],
      };
    });

    return NextResponse.json({
      trips: enriched,
      summary: { owedCents, oweCents },
    });
  } catch (error) {
    console.error('Error fetching trips:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = createTripSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const { name, description, type, baseCurrency } = parsed.data;

  try {
    const newTrip = await db.transaction(async (tx) => {
      const [insertedTrip] = await tx
        .insert(trips)
        .values({
          name,
          description: description || null,
          type,
          baseCurrency,
        })
        .returning();

      await tx.insert(tripMembers).values({
        tripId: insertedTrip.id,
        userId: auth.user.id,
        role: 'admin',
      });

      return insertedTrip;
    });

    return NextResponse.json(
      {
        trip: {
          ...newTrip,
          role: 'admin',
          myBalanceCents: 0,
          members: [
            {
              id: auth.user.id,
              name: auth.user.name,
              email: auth.user.email,
              avatarUrl: auth.user.avatarUrl,
            },
          ],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating trip:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
