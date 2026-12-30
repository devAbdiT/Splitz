import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { settlements } from '@/src/db/schema';
import { and, eq } from 'drizzle-orm';
import { apiError, parseTripId, requireTripMember } from '@/src/lib/trip-access';
import { formatZodError, settlementActionSchema } from '@/lib/schemas';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; settlementId: string }> }
) {
  const { id, settlementId: rawSettlementId } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;
  const parsedSettlement = parseTripId(rawSettlementId);
  if ('response' in parsedSettlement) {
    return apiError(400, 'Invalid settlement ID', 'INVALID_SETTLEMENT_ID');
  }

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = settlementActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const { action } = parsed.data;
  const isAdmin = access.role === 'admin';

  try {
    const [existing] = await db
      .select()
      .from(settlements)
      .where(
        and(
          eq(settlements.id, parsedSettlement.tripId),
          eq(settlements.tripId, parsedId.tripId)
        )
      );

    if (!existing) {
      // Canceling a settlement that is already deleted is safely idempotent.
      if (action === 'cancel') {
        return NextResponse.json({ success: true, alreadyCanceled: true });
      }
      return apiError(404, 'Settlement not found', 'NOT_FOUND');
    }

    if (action === 'confirm') {
      if (access.user.id !== existing.toUserId && !isAdmin) {
        return apiError(
          403,
          'Only the receiver or a trip admin can confirm this payment',
          'FORBIDDEN'
        );
      }
      // Idempotent: confirming an already-settled payment succeeds without changing settledAt.
      if (existing.status === 'settled') {
        return NextResponse.json({ settlement: existing, alreadySettled: true });
      }

      const [updated] = await db
        .update(settlements)
        .set({ status: 'settled', settledAt: new Date() })
        .where(eq(settlements.id, existing.id))
        .returning();

      return NextResponse.json({ settlement: updated });
    }

    // Cancel pending payment (payer or admin only)
    if (access.user.id !== existing.fromUserId && !isAdmin) {
      return apiError(
        403,
        'Only the payer or a trip admin can cancel this payment',
        'FORBIDDEN'
      );
    }
    if (existing.status === 'settled') {
      return apiError(
        409,
        'Confirmed payments cannot be canceled',
        'ALREADY_SETTLED'
      );
    }

    await db.delete(settlements).where(eq(settlements.id, existing.id));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating settlement:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
