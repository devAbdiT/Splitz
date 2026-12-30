import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { tripMembers, trips } from '@/src/db/schema';
import { and, eq } from 'drizzle-orm';
import { apiError, parseTripId, requireUser } from '@/src/lib/trip-access';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const auth = await requireUser(req);
  if ('response' in auth) return auth.response;

  try {
    const [membership] = await db
      .select()
      .from(tripMembers)
      .where(
        and(
          eq(tripMembers.tripId, parsedId.tripId),
          eq(tripMembers.userId, auth.user.id)
        )
      );

    if (!membership || membership.role !== 'admin') {
      return apiError(403, 'Only trip admins can restore an archived trip', 'FORBIDDEN');
    }

    const [restored] = await db
      .update(trips)
      .set({ archivedAt: null })
      .where(eq(trips.id, parsedId.tripId))
      .returning();

    if (!restored) {
      return apiError(404, 'Trip not found', 'NOT_FOUND');
    }

    return NextResponse.json({ trip: restored });
  } catch (error) {
    console.error('Error restoring trip:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
