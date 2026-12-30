import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { expenses, trips } from '@/src/db/schema';
import { and, count, eq, isNull } from 'drizzle-orm';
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

  const [{ total }] = await db
    .select({ total: count() })
    .from(expenses)
    .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt)));

  return NextResponse.json({
    trip: access.trip,
    role: access.role,
    expenseCount: Number(total || 0),
  });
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

  const { name, description, type, baseCurrency, coverImageUrl } = parsed.data;

  try {
    // Lock base currency once the trip has any active expenses so history never shifts.
    if (
      baseCurrency !== undefined &&
      baseCurrency.toUpperCase() !== (access.trip.baseCurrency || 'USD').toUpperCase()
    ) {
      const [{ total }] = await db
        .select({ total: count() })
        .from(expenses)
        .where(and(eq(expenses.tripId, parsedId.tripId), isNull(expenses.deletedAt)));

      if (Number(total || 0) > 0) {
        return apiError(
          409,
          'Base currency cannot be changed after expenses have been added.',
          'CURRENCY_LOCKED'
        );
      }
    }

    const [updatedTrip] = await db
      .update(trips)
      .set({
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(type !== undefined ? { type } : {}),
        ...(baseCurrency !== undefined ? { baseCurrency } : {}),
        ...(coverImageUrl !== undefined ? { coverImageUrl } : {}),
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
