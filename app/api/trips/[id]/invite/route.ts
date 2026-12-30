import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { invites } from '@/src/db/schema';
import { eq, and, gt } from 'drizzle-orm';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { apiError, parseTripId, requireTripAdmin } from '@/src/lib/trip-access';
import { formatZodError, inviteActionSchema } from '@/lib/schemas';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripAdmin(req, parsedId.tripId);
  if ('response' in access) return access.response;

  let rawBody: unknown = {};
  const text = await req.text();
  if (text.trim().length > 0) {
    try {
      rawBody = JSON.parse(text);
    } catch {
      return apiError(400, 'Invalid JSON body', 'INVALID_JSON');
    }
  }

  const parsed = inviteActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const { regenerate } = parsed.data;
  const protocol = req.headers.get('x-forwarded-proto') || 'http';
  const host = req.headers.get('host') || 'localhost:3000';
  const baseUrl = (process.env.APP_URL || `${protocol}://${host}`).replace(/\/$/, '');

  try {
    if (!regenerate) {
      const existing = await db
        .select()
        .from(invites)
        .where(and(eq(invites.tripId, parsedId.tripId), gt(invites.expiresAt, new Date())));

      if (existing.length > 0) {
        const active = existing[0];
        return NextResponse.json({
          inviteUrl: `${baseUrl}/invite/${active.token}`,
          qrCodeUrl: active.qrCodeUrl,
          expiresAt: active.expiresAt,
          reused: true,
        });
      }
    }

    const token = crypto.randomBytes(16).toString('hex');
    const inviteUrl = `${baseUrl}/invite/${token}`;
    const qrCodeUrl = await QRCode.toDataURL(inviteUrl);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const newInvite = await db.transaction(async (tx) => {
      await tx.delete(invites).where(eq(invites.tripId, parsedId.tripId));
      const [inserted] = await tx
        .insert(invites)
        .values({
          tripId: parsedId.tripId,
          token,
          qrCodeUrl,
          expiresAt,
        })
        .returning();
      return inserted;
    });

    return NextResponse.json({
      inviteUrl,
      qrCodeUrl: newInvite.qrCodeUrl,
      expiresAt: newInvite.expiresAt,
      reused: false,
    });
  } catch (error) {
    console.error('Error generating invite:', error);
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
    await db.delete(invites).where(eq(invites.tripId, parsedId.tripId));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error revoking invite:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
