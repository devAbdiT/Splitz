import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { users, tripMembers } from '@/src/db/schema';
import { and, eq } from 'drizzle-orm';
import {
  apiError,
  parseTripId,
  requireTripAdmin,
  requireTripMember,
} from '@/src/lib/trip-access';
import { formatZodError, memberActionSchema } from '@/lib/schemas';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsedId = parseTripId(id);
  if ('response' in parsedId) return parsedId.response;

  const access = await requireTripMember(req, parsedId.tripId);
  if ('response' in access) return access.response;

  try {
    const members = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        role: tripMembers.role,
        joinedAt: tripMembers.joinedAt,
      })
      .from(tripMembers)
      .innerJoin(users, eq(tripMembers.userId, users.id))
      .where(eq(tripMembers.tripId, parsedId.tripId))
      .orderBy(tripMembers.joinedAt);

    return NextResponse.json({ members });
  } catch (error) {
    console.error('Error fetching members:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}

export async function PATCH(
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

  const parsed = memberActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(400, formatZodError(parsed.error), 'VALIDATION_ERROR');
  }

  const data = parsed.data;

  try {
    if (data.action === 'updateRole') {
      const [updated] = await db
        .update(tripMembers)
        .set({ role: data.role })
        .where(
          and(
            eq(tripMembers.tripId, parsedId.tripId),
            eq(tripMembers.userId, data.userId)
          )
        )
        .returning();

      if (!updated) {
        return apiError(404, 'Member not found in this trip', 'MEMBER_NOT_FOUND');
      }
      return NextResponse.json({ member: updated });
    }

    // Remove member (prevent admin from accidentally removing themselves via this endpoint).
    if (data.userId === access.user.id) {
      return apiError(400, 'Admins cannot remove themselves from the trip', 'CANNOT_REMOVE_SELF');
    }

    const [removed] = await db
      .delete(tripMembers)
      .where(
        and(
          eq(tripMembers.tripId, parsedId.tripId),
          eq(tripMembers.userId, data.userId)
        )
      )
      .returning();

    if (!removed) {
      return apiError(404, 'Member not found in this trip', 'MEMBER_NOT_FOUND');
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating member:', error);
    return apiError(500, 'Internal Server Error', 'INTERNAL_ERROR');
  }
}
