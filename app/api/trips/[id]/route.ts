import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { trips } from '@/src/db/schema';
import { eq } from 'drizzle-orm';
import {
  apiError,
  parseTripId,
  requireTripAdmin,
  requireTripMember,
} from '@/src/lib/trip-access';
import { formatZodError, updateTripSchema } from '@/lib/schemas';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  return NextResponse.json({ trip: access.trip, role: access.role });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripAdmin(req, parsedId.tripId);
  if ('response' in access) return access.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = updateTripSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const { name, description, type, baseCurrency } = parsed.data;

  try {
    const [updatedTrip] = await db
      .update(trips)
      .set({
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(type !== undefined ? { type } : {}),
        ...(baseCurrency !== undefined ? { baseCurrency } : {}),
      })
      .where(eq(trips.id, parsedId.tripId))
      .returning();

    return NextResponse.json({ trip: updatedTrip });
  } catch (error) {
    console.error('Error updating trip:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripAdmin(req, parsedId.tripId);
  if ('response' in access) return access.response;

  try {
    // Archive trip (soft delete so history is preserved).
    await db
      .update(trips)
      .set({ archivedAt: new Date() })
      .where(eq(trips.id, parsedId.tripId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error archiving trip:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
