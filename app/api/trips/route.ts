import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { trips, tripMembers } from '@/src/db/schema';
import { eq, and, isNull, desc } from 'drizzle-orm';
import { apiError, requireUser } from '@/src/lib/trip-access';
import { createTripSchema, formatZodError } from '@/lib/schemas';

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  try {
    const userTrips = await db
      .select({
        id: trips.id,
        name: trips.name,
        description: trips.description,
        type: trips.type,
        coverImageUrl: trips.coverImageUrl,
        baseCurrency: trips.baseCurrency,
        createdAt: trips.createdAt,
        role: tripMembers.role,
      })
      .from(trips)
      .innerJoin(tripMembers, eq(trips.id, tripMembers.tripId))
      .where(and(eq(tripMembers.userId, auth.user.id), isNull(trips.archivedAt)))
      .orderBy(desc(trips.createdAt));

    return NextResponse.json({ trips: userTrips });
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
    // Insert trip and creator admin membership atomically.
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

    return NextResponse.json({ trip: newTrip }, { status: 201 });
  } catch (error) {
    console.error('Error creating trip:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
