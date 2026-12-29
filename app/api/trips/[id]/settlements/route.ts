import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { settlements } from '@/src/db/schema';
import {
  apiError,
  findNonMembers,
  parseTripId,
  requireTripMember,
} from '@/src/lib/trip-access';
import { createSettlementSchema, formatZodError } from '@/lib/schemas';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = createSettlementSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const { fromUserId, toUserId, amountCents, note } = parsed.data;

  try {
    // Security check 1: both users must be members of this trip.
    const nonMembers = await findNonMembers(parsedId.tripId, [fromUserId, toUserId]);
    if (nonMembers.length > 0) {
      return apiError(
        400,
        'Both payer and receiver must be members of this trip',
        'NON_MEMBER_USER'
      );
    }

    // Security check 2: only the payer, receiver, or a trip admin may record this settlement.
    const isParty = access.user.id === fromUserId || access.user.id === toUserId;
    const isAdmin = access.role === 'admin';
    if (!isParty && !isAdmin) {
      return apiError(
        403,
        'Only the payer, receiver, or a trip admin can record this settlement',
        'FORBIDDEN'
      );
    }

    const [insertedSettlement] = await db
      .insert(settlements)
      .values({
        tripId: parsedId.tripId,
        fromUserId,
        toUserId,
        amountCents,
        note: note || null,
        status: 'settled',
        settledAt: new Date(),
      })
      .returning();

    return NextResponse.json({ settlement: insertedSettlement }, { status: 201 });
  } catch (error) {
    console.error('Error creating settlement:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
